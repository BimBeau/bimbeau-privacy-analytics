/**
 * Shared motion helpers.
 *
 * Scripted animations use the durations and curves of styles/motion.css, so a number, a curve and
 * a panel that move together keep the same rhythm. Nothing moves when the visitor asked their
 * system for less motion.
 */

export const DURATION_FAST = 160;
export const DURATION = 260;
export const DURATION_MORPH = 600;
export const EASE = 'cubic-bezier(0.2, 0.8, 0.2, 1)';
export const EASE_IN_OUT = 'cubic-bezier(0.6, 0, 0.3, 1)';

/**
 * Whether the visitor asked their system for less motion. Browsers without `matchMedia` (and the
 * test environment) are treated the same way: values change at once.
 *
 * @return {boolean} True when nothing should move.
 */
export const prefersReducedMotion = () =>
	typeof window === 'undefined' ||
	typeof window.matchMedia !== 'function' ||
	Boolean(
		window.matchMedia( '(prefers-reduced-motion: reduce)' )?.matches
	);

/**
 * Animate an element with the shared rhythm.
 *
 * @param {Element|null}  element   Element to animate.
 * @param {Array<Object>} keyframes Web Animations keyframes.
 * @param {Object}        options   Web Animations options.
 * @return {Animation|null} Running animation, or null when nothing moves.
 */
export const animateElement = ( element, keyframes, options = {} ) => {
	if (
		! element ||
		typeof element.animate !== 'function' ||
		prefersReducedMotion()
	) {
		return null;
	}

	return element.animate( keyframes, {
		duration: DURATION,
		easing: EASE,
		...options,
	} );
};

/**
 * Smooth progress from 0 to 1 that starts and ends slowly.
 *
 * @param {number} progress Linear progress.
 * @return {number} Eased progress.
 */
export const easeInOut = ( progress ) =>
	progress < 0.5
		? 4 * progress ** 3
		: 1 - ( -2 * progress + 2 ) ** 3 / 2;

/**
 * Call a function on every frame with a progress from 0 to 1.
 *
 * @param {Function} onFrame  Receives the eased progress; the last call always receives 1.
 * @param {number}   duration Duration in milliseconds.
 * @return {Function} Stops the animation.
 */
export const tween = ( onFrame, duration = DURATION_MORPH ) => {
	if (
		prefersReducedMotion() ||
		typeof window.requestAnimationFrame !== 'function'
	) {
		onFrame( 1 );
		return () => {};
	}

	let frame = 0;
	let startedAt = null;
	const step = ( now ) => {
		if ( startedAt === null ) {
			startedAt = now;
		}

		const progress = Math.min( 1, ( now - startedAt ) / duration );
		onFrame( progress >= 1 ? 1 : easeInOut( progress ) );

		if ( progress < 1 ) {
			frame = window.requestAnimationFrame( step );
		}
	};

	frame = window.requestAnimationFrame( step );

	return () => window.cancelAnimationFrame( frame );
};

/**
 * Read the vertical position of keyed elements, before they are reordered.
 *
 * @param {Iterable<Element>} elements Elements to measure.
 * @param {Function}          getKey   Returns the key of an element.
 * @param {number}            origin   Top of the list, so that scrolling does not count as a move.
 * @return {Map<string, number>} Top position by key.
 */
export const measureRows = ( elements, getKey, origin = 0 ) => {
	const positions = new Map();

	Array.from( elements ).forEach( ( element ) => {
		const key = getKey( element );
		if ( key ) {
			positions.set( key, element.getBoundingClientRect().top - origin );
		}
	} );

	return positions;
};

/**
 * Move reordered rows from their previous place to the new one. A row that was not there before
 * fades in.
 *
 * @param {Iterable<Element>}   elements          Elements in their new order.
 * @param {Function}            getKey            Returns the key of an element.
 * @param {Map<string, number>} previousPositions Positions returned by measureRows().
 * @param {number}              origin            Top of the list.
 */
export const playRowMoves = ( elements, getKey, previousPositions, origin = 0 ) => {
	if ( ! previousPositions?.size || prefersReducedMotion() ) {
		return;
	}

	// Every position is read before any row starts to move.
	const tops = Array.from( elements ).map( ( element ) => [
		element,
		element.getBoundingClientRect().top - origin,
	] );

	tops.forEach( ( [ element, top ] ) => {
		const previousTop = previousPositions.get( getKey( element ) );
		if ( previousTop === undefined ) {
			animateElement( element, [ { opacity: 0 }, { opacity: 1 } ] );
			return;
		}

		const distance = previousTop - top;
		if ( Math.abs( distance ) < 1 ) {
			return;
		}

		animateElement(
			element,
			[
				{ transform: `translateY(${ distance }px)` },
				{ transform: 'none' },
			],
			{ duration: 360 }
		);
	} );
};
