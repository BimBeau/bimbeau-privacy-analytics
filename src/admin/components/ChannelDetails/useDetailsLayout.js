import { useCallback, useEffect, useLayoutEffect, useRef, useState } from '@wordpress/element';

import { tween } from '../../lib/motion';

const MOVE_DURATION = 420;
const NO_COLUMNS = [];

const getTable = ( root ) =>
	root?.querySelector( '.dataviews-view-table:not(.bbpa-ghost-table)' ) || null;
const getSlot = ( root ) => root?.querySelector( '.bbpa-acquisition-explorer__details' ) || null;
const getWidth = ( element ) => element?.getBoundingClientRect().width || 0;
const mix = ( from, to, progress ) => from + ( to - from ) * progress;

const readLayout = ( root ) => ( {
	height: root.getBoundingClientRect().height,
	details: getWidth( getSlot( root ) ),
	// A hidden column has no width.
	columns: Array.from( getTable( root )?.querySelectorAll( 'thead th' ) || [] ).map( getWidth ),
} );

// The stylesheet hides the columns named here; the last one that stays keeps the edge of the table.
const markHiddenColumns = ( root, hidden ) => {
	const count = getTable( root )?.querySelectorAll( 'thead th' ).length || 0;
	let last = count;
	while ( last > 1 && hidden.includes( last ) ) {
		last--;
	}
	root.dataset.hiddenColumns = hidden.join( ' ' );
	root.dataset.lastColumn = last < count ? String( last ) : '';
};

/**
 * Hide the columns that do not fit next to the details, the least useful first. Nothing is saved:
 * the columns chosen by the user are only hidden by the stylesheet.
 *
 * @param {Element}  root      Element that holds the list and the details.
 * @param {number[]} hideOrder Numbers of the columns that may be hidden (1 is the first column).
 * @return {number[]} Hidden columns.
 */
const fitColumns = ( root, hideOrder ) => {
	const table = getTable( root );
	const hidden = [];
	markHiddenColumns( root, hidden );

	hideOrder.some( ( column ) => {
		// One pixel too many is enough to bring a scrollbar.
		if ( ! table || table.offsetWidth <= table.parentElement.clientWidth ) {
			return true;
		}
		hidden.push( column );
		markHiddenColumns( root, hidden );
		return false;
	} );

	return hidden;
};

const setMovingLayout = ( root, layout, progress, detailsWidth ) => {
	const table = getTable( root );
	const slot = getSlot( root );
	root.classList.add( 'is-moving' );
	root.style.height = `${ layout.height }px`;
	root.style.setProperty( '--bbpa-details', progress );
	root.style.setProperty( '--bbpa-details-width', `${ detailsWidth }px` );
	if ( slot ) {
		slot.style.width = `${ layout.details }px`;
	}
	if ( table ) {
		table.style.tableLayout = 'fixed';
		table.style.width = `${ layout.columns.reduce( ( sum, width ) => sum + width, 0 ) }px`;
		Array.from( table.querySelectorAll( 'col' ) ).forEach( ( column, index ) => {
			column.style.width = `${ layout.columns[ index ] || 0 }px`;
		} );
	}
};

const clearMovingLayout = ( root ) => {
	const table = getTable( root );
	root.classList.remove( 'is-moving' );
	[ 'height', '--bbpa-details', '--bbpa-details-width' ].forEach( ( name ) =>
		root.style.removeProperty( name )
	);
	getSlot( root )?.style.removeProperty( 'width' );
	table?.style.removeProperty( 'table-layout' );
	table?.style.removeProperty( 'width' );
	table
		?.querySelectorAll( 'col' )
		.forEach( ( column ) => column.style.removeProperty( 'width' ) );
};

/**
 * Details that push their list: the panel takes its width from the table, whose columns narrow with
 * it instead of being cut. The widths are measured before and after, then every frame draws the
 * steps in between; a click during the movement starts again from where the columns are.
 *
 * @param {Object}   props
 * @param {Object}   props.rootRef   Element that holds the list and the details.
 * @param {boolean}  props.isOpen    Whether the details are open.
 * @param {number[]} props.hideOrder Numbers of the columns that may be hidden, first one first.
 * @param {string}   props.content   Changes when the columns or the rows change.
 * @param {Function} props.onClosed  Called once the details have no width left.
 * @return {{hiddenColumns: number[], holdLayout: Function}} Hidden columns, and a function to call
 *         right before `isOpen` changes.
 */
const useDetailsLayout = ( { rootRef, isOpen, hideOrder, content, onClosed } ) => {
	const [ hiddenColumns, setHiddenColumns ] = useState( NO_COLUMNS );
	const [ move, setMove ] = useState( null );
	const before = useRef( null );
	const progressRef = useRef( isOpen ? 1 : 0 );
	const detailsWidth = useRef( 0 );
	const isMoving = useRef( false );
	const stop = useRef( null );
	const wasOpen = useRef( isOpen );
	const latest = useRef( {} );
	latest.current = { hideOrder, onClosed };

	const holdLayout = useCallback( () => {
		before.current = rootRef.current ? readLayout( rootRef.current ) : null;
	}, [ rootRef ] );

	const fit = useCallback( () => {
		const next = fitColumns( rootRef.current, latest.current.hideOrder );
		setHiddenColumns( ( current ) =>
			current.join() === next.join() ? current : next
		);
	}, [ rootRef ] );

	useLayoutEffect( () => {
		const root = rootRef.current;
		if ( ! root ) {
			return;
		}
		if ( wasOpen.current === isOpen ) {
			if ( isOpen && ! isMoving.current ) {
				fit();
			}
			return;
		}
		wasOpen.current = isOpen;
		stop.current?.();
		clearMovingLayout( root );
		if ( isOpen ) {
			fit();
		}
		// The details may list the hidden columns: the movement starts once they are drawn.
		setMove( { isOpen } );
	}, [ content, fit, isOpen, rootRef ] );

	useLayoutEffect( () => {
		const root = rootRef.current;
		if ( ! root || ! move ) {
			return;
		}

		const slot = getSlot( root );
		const hidden = root.dataset.hiddenColumns;
		if ( slot ) {
			slot.inert = ! move.isOpen;
		}
		if ( ! move.isOpen ) {
			markHiddenColumns( root, NO_COLUMNS );
			slot?.style.setProperty( 'display', 'none' );
		}
		const target = readLayout( root );
		if ( move.isOpen ) {
			detailsWidth.current = target.details;
		} else {
			slot?.style.removeProperty( 'display' );
			markHiddenColumns(
				root,
				hidden ? hidden.split( ' ' ).map( Number ) : NO_COLUMNS
			);
		}

		const start = before.current || target;
		const startProgress = progressRef.current;
		const endProgress = move.isOpen ? 1 : 0;
		before.current = null;

		const draw = ( progress ) => {
			progressRef.current = mix( startProgress, endProgress, progress );
			setMovingLayout(
				root,
				{
					height: mix( start.height, target.height, progress ),
					details: mix( start.details, target.details, progress ),
					columns: target.columns.map( ( width, index ) =>
						mix( start.columns[ index ] ?? width, width, progress )
					),
				},
				progressRef.current,
				detailsWidth.current
			);
			if ( progress < 1 ) {
				return;
			}

			isMoving.current = false;
			clearMovingLayout( root );
			if ( ! move.isOpen ) {
				markHiddenColumns( root, NO_COLUMNS );
				setHiddenColumns( NO_COLUMNS );
				latest.current.onClosed();
			}
		};

		isMoving.current = true;
		draw( 0 );
		stop.current = tween( draw, MOVE_DURATION );
	}, [ move, rootRef ] );

	// A wider or narrower window leaves room for other columns.
	useEffect( () => {
		const root = rootRef.current;
		if ( ! isOpen || ! root || typeof window.ResizeObserver !== 'function' ) {
			return undefined;
		}
		let width = getWidth( root );
		const observer = new window.ResizeObserver( () => {
			const nextWidth = getWidth( root );
			if ( nextWidth !== width && ! isMoving.current ) {
				width = nextWidth;
				fit();
			}
		} );
		observer.observe( root );

		return () => observer.disconnect();
	}, [ fit, isOpen, rootRef ] );

	useEffect( () => () => stop.current?.(), [] );

	return { hiddenColumns, holdLayout };
};

export default useDetailsLayout;
