import { useLayoutEffect, useRef } from '@wordpress/element';

import { animateElement, measureRows, playRowMoves } from '../lib/motion';

const ROWS = '.dataviews-view-table:not(.bbpa-ghost-table) > tbody > tr';

/**
 * Motion of the rows of a DataViews list. The first rows rise from top to bottom; then, each time
 * the list changes (sort, search, page, period), a row that stays moves from its previous place to
 * the new one and a new row fades in.
 *
 * @param {Object}   containerRef Element that holds the table.
 * @param {Object[]} data         Rows of the list.
 * @param {Function} getItemId    Returns the stable identifier of a row.
 * @param {boolean}  isLoading    Whether the list still shows the previous rows.
 */
const useRowMotion = ( containerRef, data, getItemId, isLoading ) => {
	const positions = useRef( null );
	const shownOrder = useRef( '' );

	useLayoutEffect( () => {
		const container = containerRef.current;
		if ( ! container || isLoading ) {
			return;
		}

		const rows = Array.from( container.querySelectorAll( ROWS ) );
		// Grouped rows, or a list that draws something else than a table: nothing to follow.
		if ( rows.length !== data.length ) {
			positions.current = null;
			shownOrder.current = '';
			return;
		}

		const keys = new Map(
			rows.map( ( row, index ) => [ row, String( getItemId( data[ index ] ) ) ] )
		);
		const getKey = ( row ) => keys.get( row );
		const order = Array.from( keys.values() ).join( '\n' );
		if ( order === shownOrder.current ) {
			return;
		}

		rows.forEach( ( row ) =>
			row.getAnimations?.().forEach( ( animation ) => animation.cancel() )
		);
		// Positions are read from the top of the list: scrolling the page between two changes
		// must not move the rows.
		const origin = container.getBoundingClientRect().top;
		if ( positions.current ) {
			playRowMoves( rows, getKey, positions.current, origin );
		} else {
			rows.forEach( ( row, index ) =>
				animateElement(
					row,
					[
						{ opacity: 0, transform: 'translateY(8px)' },
						{ opacity: 1, transform: 'none' },
					],
					{ delay: Math.min( index, 12 ) * 35, fill: 'backwards' }
				)
			);
		}
		positions.current = measureRows( rows, getKey, origin );
		shownOrder.current = order;
	}, [ containerRef, data, getItemId, isLoading ] );
};

export default useRowMotion;
