import { useCallback, useEffect, useMemo, useRef, useState } from '@wordpress/element';
import { Button } from '@wordpress/components';
import { __, sprintf } from '@wordpress/i18n';
import { DataViews } from '@wordpress/dataviews';

import GhostTable from './GhostTable';
import useRowMotion from '../../hooks/useRowMotion';
import useSharedListDensity from '../../hooks/useSharedListDensity';
import {
	getStoredListColumns,
	getStoredListView,
	storeListColumns,
	storeListView,
} from '../../lib/storage';

/**
 * DataViews adds a column shown again from View options at the end of the table. Put it back at
 * its place in the field definitions instead, before the first visible column defined after it,
 * so hiding then showing a column does not change the column order.
 *
 * @param {string[]} previousFieldIds Visible field ids before the change.
 * @param {string[]} nextFieldIds     Visible field ids after the change.
 * @param {Object[]} fields           DataViews field definitions, in their default order.
 * @return {string[]} Visible field ids.
 */
export const restoreShownFieldPosition = ( previousFieldIds, nextFieldIds, fields ) => {
	if (
		! Array.isArray( previousFieldIds ) ||
		! Array.isArray( nextFieldIds ) ||
		nextFieldIds.length !== previousFieldIds.length + 1
	) {
		return nextFieldIds;
	}
	const shownId = nextFieldIds[ nextFieldIds.length - 1 ];
	if ( previousFieldIds.includes( shownId ) ) {
		return nextFieldIds;
	}
	const definitionOrder = ( fields || [] ).map( ( field ) => field.id );
	const shownIndex = definitionOrder.indexOf( shownId );
	if ( shownIndex < 0 ) {
		return nextFieldIds;
	}
	const insertAt = previousFieldIds.findIndex(
		( id ) => definitionOrder.indexOf( id ) > shownIndex
	);
	if ( insertAt < 0 ) {
		return nextFieldIds;
	}

	return [
		...previousFieldIds.slice( 0, insertAt ),
		shownId,
		...previousFieldIds.slice( insertAt ),
	];
};

const isSameFieldList = ( first, second ) =>
	Array.isArray( first ) &&
	Array.isArray( second ) &&
	first.length === second.length &&
	first.every( ( id, index ) => id === second[ index ] );

/**
 * Visible columns of a list from the columns saved by the user: the saved order and visibility,
 * limited to the fields that still exist. A default column the user never hid (a field added
 * since, or the City field once Pro is active) or cannot hide (`enableHiding: false`) is shown at
 * its default place.
 *
 * @param {Object|null} storedColumns `{ fields, hidden }` saved by `storeListColumns()`, or null.
 * @param {string[]}    defaultFields Visible field ids of the default view.
 * @param {Object[]}    fields        DataViews field definitions, in their default order.
 * @return {string[]} Visible field ids.
 */
export const resolveListColumns = ( storedColumns, defaultFields, fields ) => {
	if ( ! storedColumns || ! Array.isArray( storedColumns.fields ) ) {
		return defaultFields;
	}
	const fieldIds = ( fields || [] ).map( ( field ) => field.id );
	const lockedIds = ( fields || [] )
		.filter( ( field ) => field.enableHiding === false )
		.map( ( field ) => field.id );
	const hidden = ( Array.isArray( storedColumns.hidden ) ? storedColumns.hidden : [] ).filter(
		( id ) => ! lockedIds.includes( id )
	);

	return ( defaultFields || [] ).reduce(
		( visible, id ) =>
			visible.includes( id ) || hidden.includes( id ) || ! fieldIds.includes( id )
				? visible
				: restoreShownFieldPosition( visible, [ ...visible, id ], fields ),
		storedColumns.fields.filter( ( id ) => fieldIds.includes( id ) )
	);
};

/**
 * Visible columns saved for a list by the current user, or the default columns.
 *
 * @param {string}   listId        List identifier used by the `columnsStorageId` prop.
 * @param {string[]} defaultFields Visible field ids of the default view.
 * @param {Object[]} fields        DataViews field definitions, in their default order.
 * @return {string[]} Visible field ids.
 */
export const getInitialListColumns = ( listId, defaultFields, fields ) =>
	resolveListColumns( getStoredListColumns( listId ), defaultFields, fields );

/**
 * Initial view of a list: the default view with the sort and the number of items per page saved
 * for the list by the current user, when they are still offered.
 *
 * @param {string}   listId                List identifier used by the `columnsStorageId` prop.
 * @param {Object}   defaultView           Default DataViews view.
 * @param {Object}   options
 * @param {number[]} options.perPageSizes  Items per page offered by the list.
 * @param {Object[]} options.fields        Field definitions; a saved sort on a field that is
 *                                         missing or not sortable is ignored (optional).
 * @return {Object} DataViews view.
 */
export const getInitialListView = ( listId, defaultView, { perPageSizes, fields } = {} ) => {
	const stored = getStoredListView( listId );
	if ( ! stored ) {
		return defaultView;
	}
	const view = { ...defaultView };
	if ( stored.perPage && ( perPageSizes || [] ).includes( stored.perPage ) ) {
		view.perPage = stored.perPage;
	}
	if (
		stored.sort &&
		( ! Array.isArray( fields ) ||
			fields.some(
				( field ) => field.id === stored.sort.field && field.enableSorting !== false
			) )
	) {
		view.sort = stored.sort;
	}

	return view;
};

/**
 * Whether DataViews offers a filter for at least one field: a field filtered by value lists its
 * values in `elements` (or `getElements`) and does not opt out with `filterBy: false`.
 *
 * @param {Object[]} fields DataViews field definitions.
 * @return {boolean} Whether the list has a filter.
 */
export const hasFilterableField = ( fields ) =>
	( fields || [] ).some(
		( field ) =>
			field.filterBy !== false &&
			( ( Array.isArray( field.elements ) && field.elements.length > 0 ) ||
				typeof field.getElements === 'function' )
	);

const isSameSort = ( first, second ) =>
	( first?.field || '' ) === ( second?.field || '' ) &&
	( first?.direction || '' ) === ( second?.direction || '' );

// Column titles sorted from the largest value first; the others (names) start from A.
const isNumericField = ( field, view ) =>
	[ 'integer', 'number', 'date', 'datetime' ].includes( field?.type ) ||
	view?.layout?.styles?.[ field?.id ]?.align === 'end';

/**
 * Sort asked by one click on a column title: the natural order of the column first, then the
 * reverse one.
 *
 * @param {Object} view  DataViews view.
 * @param {Object} field Field of the column.
 * @return {{field: string, direction: string}} DataViews sort.
 */
export const getNextSort = ( view, field ) => {
	if ( view?.sort?.field === field.id ) {
		return {
			field: field.id,
			direction: view.sort.direction === 'asc' ? 'desc' : 'asc',
		};
	}

	return {
		field: field.id,
		direction: isNumericField( field, view ) ? 'desc' : 'asc',
	};
};

/**
 * Columns drawn by the DataViews table, in order: the primary column (title, picture, second
 * line), then the visible fields.
 *
 * @param {Object}   view   DataViews view.
 * @param {Object[]} fields DataViews field definitions.
 * @return {Object[]} Columns: `{ id, label, align }`.
 */
export const getTableColumns = ( view, fields ) => {
	const primaryIds = [ view?.titleField, view?.mediaField, view?.descriptionField ].filter(
		Boolean
	);
	const toColumn = ( id ) => {
		const field = ( fields || [] ).find( ( item ) => item.id === id );

		return (
			field && {
				id,
				label: field.label,
				align: view?.layout?.styles?.[ id ]?.align || 'start',
			}
		);
	};

	return [
		...primaryIds.slice( 0, 1 ),
		...( view?.fields || [] ).filter( ( id ) => ! primaryIds.includes( id ) ),
	]
		.map( toColumn )
		.filter( Boolean );
};

const isFilterSet = ( filter ) =>
	filter?.value !== undefined &&
	filter?.value !== null &&
	filter?.value !== '' &&
	! ( Array.isArray( filter?.value ) && filter.value.length === 0 );

const NO_ROWS = [];
const GHOST_ROWS = 10;

/**
 * WordPress DataViews with a row density saved per user (compact by default), and columns shown
 * again at their default place. With `columnsStorageId`, the appearance chosen by the user is saved
 * per list and per user: column order and visibility (View options, Move left / right, Hide column),
 * read back with `getInitialListColumns()`; sort and items per page, read back with
 * `getInitialListView()`; density, applied here (the shared density until the list has its own).
 * Lists without `columnsStorageId` share one density. Same props as DataViews.
 *
 * Every list has the same toolbar: the search (unless `search` is false), the filter button
 * (only when a field can be filtered), the view options and the `header` controls. With
 * `title`, the list heads its card: the title starts that row, so the card needs no header of its
 * own. `notice` (an error) is shown under that row.
 *
 * With `controls={ false }` (a summary card, such as the dashboard ones), the list shows no
 * search, filters, view options, `header` controls nor pagination: only its title, `titleAction`
 * (a link to the full report) at the end of that row, and its rows.
 *
 * One click on a column title sorts by it, a second one reverses the order, and the rows move to
 * their new place. The WordPress column menu stays one key away (Down arrow on the title); its other
 * entries (move, hide) are also in the view options. While the first rows load, and when there are
 * none, the list keeps its shape: column titles and pale rows.
 *
 * @param {Object}   props
 * @param {Object}   props.view             DataViews view.
 * @param {Function} props.onChangeView     DataViews view change handler.
 * @param {string}   props.columnsStorageId Identifier under which the columns are saved (optional).
 * @param {string}   props.title            Title shown at the start of the toolbar (optional).
 * @param {*}        props.titleAction      Content at the end of the title row, without controls (optional).
 * @param {boolean}  props.controls         Whether the toolbar controls and pagination are shown.
 * @param {*}        props.notice           Content shown before the list, such as an error (optional).
 */
const ListDataViews = ( {
	view,
	onChangeView,
	columnsStorageId,
	title,
	titleAction = null,
	controls = true,
	notice = null,
	...props
} ) => {
	const {
		fields,
		search = true,
		searchLabel,
		header,
		data = NO_ROWS,
		isLoading = false,
		getItemId = ( item ) => item.id,
		empty = null,
	} = props;
	const rowsRef = useRef( null );
	const lastRowCount = useRef( 0 );
	const settledRowCount = useRef( 0 );
	// DataViews draws its table one step after the first answer: the pale rows stay until then.
	const [ hasLoaded, setHasLoaded ] = useState( ! isLoading );
	const [ sharedDensity, setSharedDensity ] = useSharedListDensity();
	const [ listDensity, setListDensity ] = useState(
		() => ( columnsStorageId && getStoredListView( columnsStorageId )?.density ) || null
	);
	const density = listDensity || sharedDensity;

	const viewWithDensity = useMemo(
		() => ( {
			...view,
			layout: { ...( view?.layout || {} ), density },
		} ),
		[ view, density ]
	);

	const handleChangeView = useCallback(
		( nextView ) => {
			const nextDensity = nextView?.layout?.density;
			const densityChanged = Boolean( nextDensity ) && nextDensity !== density;
			if ( columnsStorageId ) {
				const changes = {
					...( densityChanged ? { density: nextDensity } : {} ),
					...( nextView?.perPage && nextView.perPage !== view?.perPage
						? { perPage: nextView.perPage }
						: {} ),
					...( nextView?.sort?.field && ! isSameSort( nextView.sort, view?.sort )
						? { sort: nextView.sort }
						: {} ),
				};
				if ( Object.keys( changes ).length ) {
					storeListView( columnsStorageId, changes );
				}
				if ( densityChanged ) {
					setListDensity( nextDensity );
				}
			} else if ( densityChanged ) {
				setSharedDensity( nextDensity );
			}
			if ( onChangeView ) {
				const nextFields = restoreShownFieldPosition(
					view?.fields,
					nextView?.fields,
					fields
				);
				if (
					columnsStorageId &&
					Array.isArray( nextFields ) &&
					! isSameFieldList( nextFields, view?.fields )
				) {
					storeListColumns( columnsStorageId, {
						fields: nextFields,
						hidden: ( fields || [] )
							.filter(
								( field ) =>
									field.enableHiding !== false &&
									! nextFields.includes( field.id )
							)
							.map( ( field ) => field.id ),
					} );
				}
				onChangeView(
					nextFields === nextView?.fields
						? nextView
						: { ...nextView, fields: nextFields }
				);
			}
		},
		[
			columnsStorageId,
			density,
			fields,
			onChangeView,
			setSharedDensity,
			view?.fields,
			view?.perPage,
			view?.sort,
		]
	);

	const isWaiting = isLoading || ! hasLoaded;
	useRowMotion( rowsRef, data, getItemId, isWaiting );

	useEffect( () => {
		if ( isLoading ) {
			return;
		}
		setHasLoaded( true );
		settledRowCount.current = data.length;
		if ( data.length ) {
			lastRowCount.current = data.length;
		}
	}, [ data, isLoading ] );

	// The titles carry the identifier of their field, to know which column a click sorts.
	const fieldsWithMarker = useMemo(
		() =>
			( fields || [] ).map( ( field ) => ( {
				...field,
				header: (
					<span data-bbpa-field={ field.id }>
						{ field.header || field.label || field.id }
					</span>
				),
			} ) ),
		[ fields ]
	);
	const getSortedField = ( event ) => {
		const button = event.target.closest?.( '.dataviews-view-table-header-button' );
		const fieldId = button
			?.querySelector( '[data-bbpa-field]' )
			?.getAttribute( 'data-bbpa-field' );
		const field = fieldId && ( fields || [] ).find( ( item ) => item.id === fieldId );

		return field && field.enableSorting !== false ? field : null;
	};
	// The menu of the column opens on press: the press is kept from it, the click sorts.
	const holdMenu = ( event ) => {
		if ( event.button === 0 && getSortedField( event ) ) {
			event.stopPropagation();
		}
	};
	const sortOnClick = ( event ) => {
		const field = getSortedField( event );
		if ( ! field ) {
			return;
		}
		event.preventDefault();
		event.stopPropagation();
		handleChangeView( {
			...viewWithDensity,
			sort: getNextSort( viewWithDensity, field ),
		} );
	};

	// While a new answer loads, DataViews keeps the rows of the previous one.
	const hasRows =
		hasLoaded &&
		( data.length > 0 || ( isLoading && settledRowCount.current > 0 ) );
	const searchText = search ? String( view?.search || '' ).trim() : '';
	const hasFilters = ( view?.filters || [] ).some( isFilterSet );
	const isNarrowed = searchText !== '' || hasFilters;
	const renderEmptyMessage = () => {
		if ( ! isNarrowed ) {
			return empty;
		}

		return (
			<>
				<p className="bbpa-list-ghost__title">
					{ searchText
						? sprintf(
								/* translators: %s: Searched text. */
								__( 'Nothing for “%s”', 'bimbeau-privacy-analytics' ),
								searchText
						  )
						: __( 'Nothing with these filters', 'bimbeau-privacy-analytics' ) }
				</p>
				<Button
					variant="secondary"
					onClick={ () =>
						handleChangeView( {
							...viewWithDensity,
							search: '',
							filters: [],
							page: 1,
						} )
					}
				>
					{ hasFilters
						? __( 'Clear the filters', 'bimbeau-privacy-analytics' )
						: __( 'Clear the search', 'bimbeau-privacy-analytics' ) }
				</Button>
			</>
		);
	};
	const renderGhost = () => {
		// An error is told above the list: no row is expected.
		if ( notice && ! isWaiting ) {
			return null;
		}

		return (
			<div className={ `bbpa-list-ghost${ isWaiting ? '' : ' bbpa-list-ghost--empty' }` }>
				<GhostTable
					columns={ getTableColumns( viewWithDensity, fields ) }
					rowCount={
						isWaiting
							? Math.min( view?.perPage || GHOST_ROWS, GHOST_ROWS )
							: Math.max( 5, Math.min( lastRowCount.current, GHOST_ROWS ) )
					}
					density={ density }
					hasSecondLine={ Boolean(
						viewWithDensity.descriptionField &&
							viewWithDensity.showDescription !== false
					) }
					isWaiting={ isWaiting }
				/>
				{ isWaiting ? (
					<p className="screen-reader-text" role="status">
						{ __( 'Loading…', 'bimbeau-privacy-analytics' ) }
					</p>
				) : (
					<div className="bbpa-list-ghost__message" role="status">
						{ renderEmptyMessage() }
					</div>
				) }
			</div>
		);
	};

	// The parts of the default DataViews layout in the same toolbar for every list: the title (when
	// the list heads its card), then the search, the filters, the view options and `header`.
	return (
		<DataViews
			{ ...props }
			fields={ fieldsWithMarker }
			view={ viewWithDensity }
			onChangeView={ handleChangeView }
		>
			<div
				className={ `dataviews__view-actions bbpa-dataviews-header${
					title ? '' : ' bbpa-dataviews-header--untitled'
				}` }
			>
				{ title ? (
					<strong className="bbpa-card__title bbpa-dataviews-header__title">
						{ title }
					</strong>
				) : null }
				{ controls ? (
					<div className="bbpa-dataviews-header__tools">
						{ search ? <DataViews.Search label={ searchLabel } /> : null }
						{ hasFilterableField( fields ) ? <DataViews.FiltersToggle /> : null }
						<DataViews.ViewConfig />
						{ header }
					</div>
				) : (
					titleAction
				) }
			</div>
			{ notice }
			{ controls ? (
				<DataViews.FiltersToggled className="dataviews-filters__container" />
			) : null }
			{ hasRows ? (
				// The titles are buttons already: the wrapper only listens to them first.
				<div
					ref={ rowsRef }
					className="bbpa-list-rows"
					onPointerDownCapture={ holdMenu }
					onMouseDownCapture={ holdMenu }
					onClickCapture={ sortOnClick }
				>
					<DataViews.Layout />
				</div>
			) : (
				renderGhost()
			) }
			{ controls ? <DataViews.Footer /> : null }
		</DataViews>
	);
};

export default ListDataViews;
