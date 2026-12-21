import { useRef } from '@wordpress/element';

/**
 * Payloads of a period and of the one it is compared with, changed together.
 *
 * While either of them loads, the last complete pair stays on screen: a value is never shown next
 * to the change of another period, and the change does not blink. The very first values do not wait
 * for the comparison. Both requests keep their previous data: useKeptEndpoint(), or
 * useAdminEndpoint() with `keepPreviousData`.
 *
 * @param {Object}  current     State of useAdminEndpoint() for the selected period.
 * @param {Object}  previous    State of useAdminEndpoint() for the compared period.
 * @param {boolean} hasPrevious Whether a comparison is asked for.
 * @return {{data: *, previousData: *, isLoading: boolean, isPreviousLoading: boolean}} Pair to show.
 */
const usePairedRequests = ( current, previous, hasPrevious = true ) => {
	const shown = useRef( null );
	const isCurrentLoading = Boolean( current.isLoading || current.isRefreshing );
	const isPreviousLoading =
		hasPrevious && Boolean( previous.isLoading || previous.isRefreshing );
	const isSettled = ! isCurrentLoading && ! isPreviousLoading;

	if ( isSettled ) {
		// A failed request has no data to keep: the next period starts from an empty frame.
		shown.current = current.data
			? { data: current.data, previousData: previous.data }
			: null;
	}

	// The values of another subject are not kept, even while its own ones load.
	const pair = current.data ? shown.current : null;

	return pair && ! isSettled
		? { ...pair, isLoading: true, isPreviousLoading: false }
		: {
				data: current.data,
				previousData: previous.data,
				isLoading: isCurrentLoading,
				isPreviousLoading,
		  };
};

export default usePairedRequests;
