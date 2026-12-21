import { useEffect, useLayoutEffect, useRef } from '@wordpress/element';
import { TabPanel } from '@wordpress/components';

import { animateElement, DURATION } from '../../lib/motion';

/**
 * Place the line under the selected tab. The stylesheet moves and stretches it.
 *
 * @param {Element|null} root Tab panel element.
 */
const placeIndicator = ( root ) => {
	const list = root?.querySelector( '[role="tablist"]' );
	const tab = list?.querySelector( '[role="tab"][aria-selected="true"]' );
	if ( ! list || ! tab ) {
		return;
	}

	list.style.setProperty( '--bbpa-tab-left', `${ tab.offsetLeft }px` );
	list.style.setProperty( '--bbpa-tab-width', `${ tab.offsetWidth }` );
	list.classList.add( 'has-sliding-indicator' );
};

/**
 * Content of one tab: it comes from the side of the tab that was clicked, and the frame changes
 * height with it instead of jumping.
 *
 * @param {Object}  props           Component props.
 * @param {string}  props.name      Selected tab.
 * @param {number}  props.index     Position of the selected tab.
 * @param {Object}  props.previous  Ref holding the last shown tab and its height.
 * @param {Element} props.children  Tab content.
 */
const SlidingContent = ( { name, index, previous, children } ) => {
	const contentRef = useRef( null );

	useLayoutEffect( () => {
		const content = contentRef.current;
		const last = previous.current;

		if ( content && last && last.name !== name ) {
			const direction = index > last.index ? 1 : -1;
			animateElement( content, [
				{
					opacity: 0,
					transform: `translateX(${ direction * 28 }px)`,
				},
				{ opacity: 1, transform: 'none' },
			] );

			const nextHeight = content.offsetHeight;
			if ( last.height && Math.abs( nextHeight - last.height ) > 8 ) {
				animateElement(
					content.parentElement,
					[
						{ height: `${ last.height }px`, overflow: 'clip' },
						{ height: `${ nextHeight }px`, overflow: 'clip' },
					],
					{ duration: DURATION + 60 }
				);
			}
		}

		previous.current = { name, index, height: content?.offsetHeight || 0 };

		return () => {
			// Height just before the content is replaced.
			if ( previous.current && content ) {
				previous.current.height =
					content.offsetHeight || previous.current.height;
			}
		};
	}, [ index, name, previous ] );

	return <div ref={ contentRef }>{ children }</div>;
};

/**
 * WordPress TabPanel with a line that slides to the selected tab.
 *
 * Same props as TabPanel.
 *
 * @param {Object}   props           TabPanel props.
 * @param {Function} props.children  Renders the content of a tab.
 * @param {string}   props.className Additional CSS class.
 */
const SlidingTabPanel = ( { children, className = '', ...props } ) => {
	const rootRef = useRef( null );
	const previous = useRef( null );

	// The selected tab is known by TabPanel only: follow the attribute it sets.
	useEffect( () => {
		const list = rootRef.current?.querySelector( '[role="tablist"]' );
		if ( ! list ) {
			return undefined;
		}

		const update = () => placeIndicator( rootRef.current );
		update();

		const mutations = window.MutationObserver
			? new window.MutationObserver( update )
			: null;
		mutations?.observe( list, {
			attributes: true,
			attributeFilter: [ 'aria-selected' ],
			childList: true,
			subtree: true,
		} );
		const sizes = window.ResizeObserver
			? new window.ResizeObserver( update )
			: null;
		sizes?.observe( list );

		return () => {
			mutations?.disconnect();
			sizes?.disconnect();
		};
	}, [] );

	return (
		<div ref={ rootRef } className="bbpa-sliding-tabs">
			<TabPanel { ...props } className={ className }>
				{ ( tab ) => (
					<SlidingContent
						name={ tab.name }
						index={ ( props.tabs || [] ).findIndex(
							( { name } ) => name === tab.name
						) }
						previous={ previous }
					>
						{ children( tab ) }
					</SlidingContent>
				) }
			</TabPanel>
		</div>
	);
};

export default SlidingTabPanel;
