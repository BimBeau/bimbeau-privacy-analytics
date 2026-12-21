import { useRef } from '@wordpress/element';

import useAdminEndpoint from '../api/useAdminEndpoint';

/**
 * Admin request of a card that keeps its values while the next period loads.
 *
 * `isLoading` is true for the first values only, so a card shows its loading state once; after
 * that, `isRefreshing` tells that newer values are on their way. Values are dropped when they
 * describe something else: another route, or another `scope` (the page of a details screen).
 *
 * @param {string} path          REST path.
 * @param {Object} params        Request parameters.
 * @param {Object} options       useAdminEndpoint() options.
 * @param {string} options.scope What the values describe, apart from the period.
 * @return {{data: *, isLoading: boolean, isRefreshing: boolean, error: Object|null}} Request state.
 */
const useKeptEndpoint = ( path, params, { scope = '', ...options } = {} ) => {
	const { data, isLoading, error } = useAdminEndpoint( path, params, {
		...options,
		keepPreviousData: true,
	} );
	const subject = `${ path }|${ scope }`;
	const known = useRef( { data: null, subject } );

	if ( known.current.data !== data ) {
		known.current = { data, subject };
	}

	const isOther = Boolean( data ) && known.current.subject !== subject;
	const kept = isOther ? null : data;

	return {
		data: kept,
		isLoading: ( isLoading && ! kept ) || isOther,
		isRefreshing: isLoading && Boolean( kept ),
		error,
	};
};

export default useKeptEndpoint;
