import { useLayoutEffect, useRef, useState } from '@wordpress/element';

import { animateElement, DURATION } from '../../lib/motion';

/**
 * Content that unfolds and folds back with its height.
 *
 * The content leaves the page once folded, so nothing inside it can be reached or read. Without
 * animation (reduced motion, tests) both changes are immediate.
 *
 * @param {Object}   props           Component props.
 * @param {boolean}  props.isOpen    Whether the content is shown.
 * @param {string}   props.className Additional CSS class.
 * @param {Function} props.onFolded  Called when the content has finished folding.
 * @param {Element}  props.children  Content.
 */
const Fold = ( { isOpen, className = '', onFolded, children, ...props } ) => {
	const [ isMounted, setIsMounted ] = useState( isOpen );
	const foldRef = useRef( null );
	const wasOpen = useRef( isOpen );
	const animation = useRef( null );
	const onFoldedRef = useRef( onFolded );
	onFoldedRef.current = onFolded;

	if ( isOpen && ! isMounted ) {
		setIsMounted( true );
	}

	useLayoutEffect( () => {
		if ( wasOpen.current === isOpen ) {
			return;
		}
		wasOpen.current = isOpen;

		const fold = foldRef.current;
		const isInterrupted = animation.current?.playState === 'running';
		// A change of mind starts from the height the content has reached.
		const reached = fold?.offsetHeight || 0;
		animation.current?.cancel();

		const height = `${ fold?.offsetHeight || 0 }px`;
		let from = isOpen ? '0px' : height;
		if ( isInterrupted ) {
			from = `${ reached }px`;
		}
		const folding = animateElement(
			fold,
			[
				{
					height: from,
					opacity: isOpen ? 0 : 1,
					overflow: 'clip',
				},
				{
					height: isOpen ? height : '0px',
					opacity: isOpen ? 1 : 0,
					overflow: 'clip',
				},
			],
			{ duration: DURATION + 60, fill: isOpen ? 'none' : 'forwards' }
		);
		animation.current = folding;

		if ( isOpen ) {
			return;
		}

		const finish = () => {
			if ( ! wasOpen.current ) {
				setIsMounted( false );
				onFoldedRef.current?.();
			}
		};
		if ( folding ) {
			folding.onfinish = finish;
		} else {
			finish();
		}
	}, [ isOpen ] );

	if ( ! isMounted ) {
		return null;
	}

	return (
		<div
			{ ...props }
			ref={ foldRef }
			className={ `bbpa-fold ${ className }`.trim() }
		>
			{ children }
		</div>
	);
};

export default Fold;
