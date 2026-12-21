/** Width under which WordPress switches its admin to the phone layout. */
export const PHONE_QUERY = '(max-width: 782px)';

/**
 * Whether a media query matches now. Browsers without `matchMedia` get the desktop layout.
 *
 * @param {string} query Media query.
 * @return {boolean} True when it matches.
 */
export const matchesMediaQuery = ( query ) =>
	typeof window !== 'undefined' &&
	typeof window.matchMedia === 'function' &&
	Boolean( window.matchMedia( query )?.matches );

/**
 * Whether the page is read on a phone (or a window as narrow).
 *
 * @return {boolean} True below the phone breakpoint.
 */
export const isPhoneViewport = () => matchesMediaQuery( PHONE_QUERY );
