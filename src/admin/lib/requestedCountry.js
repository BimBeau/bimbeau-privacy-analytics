import { useEffect, useState } from '@wordpress/element';

/** Query arg that opens the countries map on a country. */
export const COUNTRY_PARAM = 'bbpa_country';

const readParam = () =>
	typeof window === 'undefined'
		? null
		: new URLSearchParams( window.location.search ).get( COUNTRY_PARAM );

/**
 * Country a link asked for, used once: the address is cleaned so that the next links of the page and
 * a reload do not open it again.
 *
 * @return {string} Two-letter code in capitals, or an empty string.
 */
const useRequestedCountry = () => {
	const [ param ] = useState( readParam );

	useEffect( () => {
		if ( param === null ) {
			return;
		}

		const url = new URL( window.location.href );
		url.searchParams.delete( COUNTRY_PARAM );
		window.history.replaceState( window.history.state, '', url );
	}, [ param ] );

	return /^[a-z]{2}$/i.test( param || '' ) ? param.toUpperCase() : '';
};

export default useRequestedCountry;
