import { useCallback, useEffect, useRef } from '@wordpress/element';
import { Button, Modal } from '@wordpress/components';
import { __ } from '@wordpress/i18n';

import { animateElement } from '../../lib/motion';
import FeatureIcon from '../icons/FeatureIcon';

const SHEET_EASE = 'cubic-bezier(0.16, 1, 0.3, 1)';
// Pulled further down than this, the sheet closes when released.
const CLOSE_DISTANCE = 72;

/**
 * Panel that rises from the bottom of a phone screen.
 *
 * It closes with its button, a tap outside, Escape, or by pulling it down. The content receives a
 * `close` function so a choice can let the sheet go down before anything else changes.
 *
 * @param {Object}   props           Component props.
 * @param {string}   props.title     Title of the sheet.
 * @param {Function} props.onClose   Called once the sheet is out of the screen.
 * @param {string}   props.className Additional CSS class.
 * @param {Function} props.children  Render function: receives `close`.
 */
const BottomSheet = ( { title, onClose, className = '', children } ) => {
	const contentRef = useRef( null );
	const drag = useRef( null );
	const isClosing = useRef( false );

	const getFrame = () =>
		contentRef.current?.closest( '.components-modal__frame' ) || null;

	const close = useCallback(
		( afterClose ) => {
			if ( isClosing.current ) {
				return;
			}

			isClosing.current = true;
			const finish = () => {
				onClose();
				if ( typeof afterClose === 'function' ) {
					afterClose();
				}
			};
			const frame = getFrame();
			const animation = animateElement(
				frame,
				[
					{ transform: frame?.style.transform || 'none' },
					{ transform: 'translateY(100%)' },
				],
				{ duration: 220, easing: 'ease-in', fill: 'forwards' }
			);
			animateElement(
				frame?.parentElement,
				[
					{ backgroundColor: 'rgba(0, 0, 0, 0.35)' },
					{ backgroundColor: 'rgba(0, 0, 0, 0)' },
				],
				{ duration: 220, fill: 'forwards' }
			);

			if ( animation ) {
				animation.onfinish = finish;
			} else {
				finish();
			}
		},
		[ onClose ]
	);

	useEffect( () => {
		const frame = getFrame();
		animateElement(
			frame,
			[ { transform: 'translateY(100%)' }, { transform: 'none' } ],
			{ duration: 380, easing: SHEET_EASE }
		);
	}, [] );

	const onPointerDown = ( event ) => {
		if ( event.target.closest( 'button' ) ) {
			return;
		}

		drag.current = event.clientY;
		event.currentTarget.setPointerCapture?.( event.pointerId );
	};
	const onPointerMove = ( event ) => {
		if ( drag.current === null ) {
			return;
		}

		const frame = getFrame();
		if ( frame ) {
			frame.style.transform = `translateY(${ Math.max(
				0,
				event.clientY - drag.current
			) }px)`;
		}
	};
	const onPointerUp = ( event ) => {
		if ( drag.current === null ) {
			return;
		}

		const distance = event.clientY - drag.current;
		drag.current = null;

		if ( distance > CLOSE_DISTANCE ) {
			close();
			return;
		}

		const frame = getFrame();
		if ( frame ) {
			animateElement( frame, [
				{ transform: frame.style.transform || 'none' },
				{ transform: 'none' },
			] );
			frame.style.transform = '';
		}
	};

	return (
		<Modal
			title={ title }
			onRequestClose={ () => close() }
			// The sheet plays its own way out: it handles these two gestures below.
			shouldCloseOnClickOutside={ false }
			shouldCloseOnEsc={ false }
			__experimentalHideHeader
			className={ [ 'bbpa-bottom-sheet', className ]
				.filter( Boolean )
				.join( ' ' ) }
			overlayClassName="bbpa-bottom-sheet__overlay"
		>
			{ /* eslint-disable-next-line jsx-a11y/no-static-element-interactions -- Escape must work wherever the focus is in the sheet. */ }
			<div
				ref={ contentRef }
				onKeyDown={ ( event ) => {
					if ( event.key === 'Escape' ) {
						event.stopPropagation();
						close();
					}
				} }
			>
				<button
					type="button"
					className="bbpa-bottom-sheet__outside"
					tabIndex={ -1 }
					aria-hidden="true"
					onClick={ () => close() }
				/>
				<div
					className="bbpa-bottom-sheet__header"
					onPointerDown={ onPointerDown }
					onPointerMove={ onPointerMove }
					onPointerUp={ onPointerUp }
					onPointerCancel={ onPointerUp }
				>
					<span
						className="bbpa-bottom-sheet__grip"
						aria-hidden="true"
					/>
					<h2 className="bbpa-bottom-sheet__title">{ title }</h2>
					<Button
						className="bbpa-bottom-sheet__close"
						label={ __( 'Close', 'bimbeau-privacy-analytics' ) }
						onClick={ () => close() }
					>
						<FeatureIcon name="close" size={ 20 } />
					</Button>
				</div>
				<div className="bbpa-bottom-sheet__content">
					{ children( close ) }
				</div>
			</div>
		</Modal>
	);
};

export default BottomSheet;
