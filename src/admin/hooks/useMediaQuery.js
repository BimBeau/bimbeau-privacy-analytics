import { useEffect, useState } from '@wordpress/element';

import { matchesMediaQuery } from '../lib/viewport';

/**
 * Whether a media query matches, kept up to date when the window changes.
 *
 * @param {string} query Media query.
 * @return {boolean} True while it matches.
 */
const useMediaQuery = ( query ) => {
	const [ matches, setMatches ] = useState( () => matchesMediaQuery( query ) );

	useEffect( () => {
		if ( typeof window === 'undefined' || ! window.matchMedia ) {
			return undefined;
		}

		const mediaQueryList = window.matchMedia( query );
		const handleChange = ( event ) => setMatches( event.matches );

		setMatches( mediaQueryList.matches );
		mediaQueryList.addEventListener?.( 'change', handleChange );

		return () => mediaQueryList.removeEventListener?.( 'change', handleChange );
	}, [ query ] );

	return matches;
};

export default useMediaQuery;
