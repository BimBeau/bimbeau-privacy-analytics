import { useEffect, useState } from '@wordpress/element';

/** Query arg that opens a report with its list already searched. */
export const LIST_SEARCH_PARAM = 'bbpa_search';

const MAX_LENGTH = 200;

const readRequestedSearch = () => {
	if ( typeof window === 'undefined' ) {
		return '';
	}

	return (
		new URLSearchParams( window.location.search ).get( LIST_SEARCH_PARAM ) ||
		''
	)
		.trim()
		.slice( 0, MAX_LENGTH );
};

/**
 * Search a link asked for, used once: the address is cleaned so that the next links of the page and
 * a reload do not search again.
 *
 * @param {boolean} isEnabled Whether the list can be searched.
 * @return {string} Search to start the list with.
 */
export const useRequestedListSearch = ( isEnabled = true ) => {
	const [ requested ] = useState( () =>
		isEnabled ? readRequestedSearch() : ''
	);

	useEffect( () => {
		if ( ! requested ) {
			return;
		}

		const url = new URL( window.location.href );
		url.searchParams.delete( LIST_SEARCH_PARAM );
		window.history.replaceState( window.history.state, '', url );
	}, [ requested ] );

	return requested;
};
