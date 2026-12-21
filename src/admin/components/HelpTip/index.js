import { useCallback, useEffect, useId, useRef, useState } from '@wordpress/element';
import { Popover } from '@wordpress/components';
import { __, sprintf } from '@wordpress/i18n';

// Time to travel from the icon to the bubble without closing it.
const CLOSE_DELAY = 140;

/**
 * Quiet "?" that is always visible, with a bubble that grows out of it.
 *
 * The bubble opens on hover, on keyboard focus and on a tap, stays open while the pointer is over
 * it, and closes with Escape, a tap elsewhere or a second tap.
 *
 * @param {Object} props           Component props.
 * @param {string} props.label     What the help is about ("Visitors").
 * @param {*}      props.children  Help text.
 * @param {string} props.className Additional CSS class of the button.
 */
const HelpTip = ( { label, children, className = '' } ) => {
	const [ isOpen, setIsOpen ] = useState( false );
	const [ anchor, setAnchor ] = useState( null );
	const closeTimer = useRef( null );
	const bubbleRef = useRef( null );
	const wasOpenOnPress = useRef( false );
	const bubbleId = `bbpa-help-${ useId() }`;

	const open = useCallback( () => {
		window.clearTimeout( closeTimer.current );
		setIsOpen( true );
	}, [] );
	const close = useCallback( () => {
		window.clearTimeout( closeTimer.current );
		setIsOpen( false );
	}, [] );
	const closeSoon = useCallback( () => {
		window.clearTimeout( closeTimer.current );
		closeTimer.current = window.setTimeout( close, CLOSE_DELAY );
	}, [ close ] );

	useEffect( () => () => window.clearTimeout( closeTimer.current ), [] );

	useEffect( () => {
		if ( ! isOpen ) {
			return undefined;
		}

		const onKeyDown = ( event ) => {
			if ( event.key === 'Escape' ) {
				event.stopPropagation();
				close();
			}
		};
		// Safari gives no focus to a button that is tapped: its blur cannot be relied on.
		const onPointerDown = ( event ) => {
			if (
				! anchor?.contains( event.target ) &&
				! bubbleRef.current?.contains( event.target )
			) {
				close();
			}
		};
		document.addEventListener( 'keydown', onKeyDown, true );
		document.addEventListener( 'pointerdown', onPointerDown, true );

		return () => {
			document.removeEventListener( 'keydown', onKeyDown, true );
			document.removeEventListener( 'pointerdown', onPointerDown, true );
		};
	}, [ anchor, close, isOpen ] );

	return (
		<>
			<button
				ref={ setAnchor }
				type="button"
				className={ [ 'bbpa-help-tip', className ]
					.filter( Boolean )
					.join( ' ' ) }
				aria-label={ sprintf(
					/* translators: %s: name of the metric or setting explained by the help bubble. */
					__( 'Help: %s', 'bimbeau-privacy-analytics' ),
					label
				) }
				aria-expanded={ isOpen }
				aria-describedby={ isOpen ? bubbleId : undefined }
				onPointerEnter={ ( event ) =>
					event.pointerType === 'mouse' && open()
				}
				onPointerLeave={ ( event ) =>
					event.pointerType === 'mouse' && closeSoon()
				}
				onPointerDown={ ( event ) => {
					wasOpenOnPress.current =
						isOpen && event.pointerType !== 'mouse';
				} }
				onFocus={ open }
				onBlur={ closeSoon }
				onClick={ ( event ) => {
					event.stopPropagation();
					if ( wasOpenOnPress.current ) {
						wasOpenOnPress.current = false;
						close();
					} else {
						open();
					}
				} }
			>
				<span aria-hidden="true">?</span>
			</button>
			{ isOpen && anchor ? (
				<Popover
					anchor={ anchor }
					placement="bottom-start"
					offset={ 8 }
					shift
					focusOnMount={ false }
					animate={ false }
					className="bbpa-help-tip__popover"
					onClose={ close }
				>
					<div
						ref={ bubbleRef }
						id={ bubbleId }
						role="tooltip"
						className="bbpa-help-tip__bubble"
						onPointerEnter={ open }
						onPointerLeave={ closeSoon }
					>
						<strong className="bbpa-help-tip__title">
							{ label }
						</strong>
						{ children }
					</div>
				</Popover>
			) : null }
		</>
	);
};

export default HelpTip;
