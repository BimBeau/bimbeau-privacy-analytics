import { useEffect, useMemo, useRef, useState } from '@wordpress/element';
import { __, sprintf } from '@wordpress/i18n';
import { Button, Tooltip } from '@wordpress/components';
import { arrowRight } from '@wordpress/icons';
import ListDataViews, { getInitialListColumns, getInitialListView } from '../ListDataViews';

import useAdminEndpoint from '../../api/useAdminEndpoint';
import BrandNotice from '../BrandNotice';
import DataState from '../DataState';
import FeatureIcon from '../icons/FeatureIcon';
import MetricTrend from '../MetricTrend';
import MiniSparkline, { getSeriesMaxValue } from '../MiniSparkline';
import PageTitle from '../PageTitle';
import ReportExportAction from '../ReportExportAction';
import {
	normalizeReferrerHost,
	useReferrerFavicons,
} from '../ReferrerLabel/faviconCache';
import {
	ADMIN_CONFIG,
	normalizeBooleanSetting,
} from '../../constants';
import useSharedPageLabelDisplay from '../../hooks/useSharedPageLabelDisplay';
import { decodeHtmlEntities, formatNumber } from '../../lib/formatters';
import { DATAVIEWS_PER_PAGE_SIZES } from '../../lib/dataviewsConfig';
import { getViewFilterValue } from '../../lib/listFilters';
import { useRequestedListSearch } from '../../lib/listSearch';
import { foldText } from '../../lib/textMatch';
import { isPhoneViewport } from '../../lib/viewport';
import { getPreviousRange } from '../../lib/date';
import { registerDataViewsTranslations } from '../../lib/dataviewsTranslations';
import {
	MIN_METRIC_FOR_RANKING,
	getChangeSortValue,
	getChangeThresholdValue,
	getDurationSortValue,
	rankReportItems,
} from '../../lib/reportRanking';

const getRowId = ( row ) => row.id;

// Rows of a summary card (`viewAllHref`).
const SUMMARY_ROWS = 10;

// Rows loaded at once when a list searches or ranks in the browser (the API accepts up to 1000).
const BROWSER_SEARCH_MAX_ITEMS = 1000;

export const LABEL_FIELD = 'label';
export const PAGE_TITLE_FIELD = 'page_title';
// Change against the previous period and daily series of the main metric, in their own columns.
export const CHANGE_FIELD = 'change';
export const SERIES_FIELD = 'trend';
// Picture next to the label (an author avatar), in the DataViews media slot of the primary column.
export const MEDIA_FIELD = 'media';
// Second line under the label (the role of an author), in the DataViews description slot.
export const DESCRIPTION_FIELD = 'description';

export const truncateDisplayedLabel = ( value, maxLength ) => {
	const text = typeof value === 'string' ? value : String( value || '' );
	const characters = Array.from( text );

	if ( ! maxLength || characters.length <= maxLength ) {
		return text;
	}

	if ( maxLength <= 3 ) {
		return '.'.repeat( maxLength );
	}

	return `${ characters.slice( 0, maxLength - 3 ).join( '' ) }...`;
};

/**
 * Column header with an optional help tooltip. The header sits inside the column menu button,
 * so the help icon is not focusable: its text is also given as the field description.
 *
 * @param {Object} props          Component props.
 * @param {string} props.label    Column label.
 * @param {string} props.helpText Help text.
 */
const HeaderWithHelp = ( { label, helpText } ) => (
	<Tooltip text={ helpText }>
		<span className="bbpa-report-table__metric-header">
			<span>{ label }</span>
			<span className="bbpa-help-tip" aria-hidden="true">
				?
			</span>
		</span>
	</Tooltip>
);

const withHelp = ( field, helpText ) =>
	helpText
		? {
				...field,
				header: <HeaderWithHelp label={ field.label } helpText={ helpText } />,
				description: helpText,
		  }
		: field;

/**
 * Server sort key of a DataViews sort field.
 *
 * @param {Object}   view          DataViews view.
 * @param {string}   metricKey     Sort key of the metric.
 * @param {string[]} extraSortKeys Other fields the endpoint sorts by.
 * @return {{orderby: string, order: string}} Sort parameters.
 */
export const getReportSortParams = ( view, metricKey, extraSortKeys = [] ) => {
	const field = view?.sort?.field;
	const orderby = [
		LABEL_FIELD,
		PAGE_TITLE_FIELD,
		metricKey,
		...extraSortKeys,
	].includes( field )
		? field
		: metricKey;

	return {
		orderby,
		order: view?.sort?.direction === 'asc' ? 'asc' : 'desc',
	};
};

/**
 * Columns ranked in the browser, because the endpoints do not sort by them.
 *
 * @param {Object}  options                    Options.
 * @param {boolean} options.showMetricTrend    Whether the list compares with the previous period.
 * @param {boolean} options.inlineMetricChange Whether the change shares the metric cell (no column).
 * @param {string}  options.extraMetricKey     Value key of the extra metric column, when shown.
 * @return {string[]} Field identifiers.
 */
export const getBrowserRankedFields = ( {
	showMetricTrend,
	inlineMetricChange,
	extraMetricKey,
} ) => [
	...( showMetricTrend && ! inlineMetricChange ? [ CHANGE_FIELD ] : [] ),
	...( extraMetricKey ? [ extraMetricKey ] : [] ),
];

/**
 * Value of a report list filter, when it is set to one of the offered values.
 *
 * @param {Object} view        DataViews view.
 * @param {Object} filterField Item of the `filterFields` prop.
 * @return {string} Selected value, or ''.
 */
const getOfferedFilterValue = ( view, filterField ) => {
	const value = getViewFilterValue( view, filterField.id );

	return value &&
		( filterField.elements || [] ).some( ( element ) => element.value === value )
		? value
		: '';
};

/**
 * Request parameters of the server filters of a report list.
 *
 * @param {Object}   view         DataViews view.
 * @param {Object[]} filterFields `filterFields` prop: `{ id, param, elements }`.
 * @return {Object} `{ [param]: value }` for each filter set to an offered value.
 */
export const getReportFilterParams = ( view, filterFields = [] ) =>
	filterFields.reduce( ( params, filterField ) => {
		const value = getOfferedFilterValue( view, filterField );
		if ( value && filterField.param ) {
			params[ filterField.param ] = value;
		}

		return params;
	}, {} );

/**
 * Browser filters of a report list set to an offered value.
 *
 * @param {Object}   view         DataViews view.
 * @param {Object[]} filterFields `filterFields` prop; browser filters have `matches( item, value )`.
 * @return {Object[]} `{ matches, value }` for each active browser filter.
 */
export const getActiveBrowserFilters = ( view, filterFields = [] ) =>
	filterFields
		.filter( ( filterField ) => typeof filterField.matches === 'function' )
		.map( ( filterField ) => ( {
			matches: filterField.matches,
			value: getOfferedFilterValue( view, filterField ),
		} ) )
		.filter( ( filter ) => filter.value !== '' );

/**
 * Whether a page list shows the address under the page title (View options > URL). Both displays
 * saved when the URL and Title were two columns (`url`, `title`) show it; `title_only` hides it.
 *
 * @param {string} pageLabelDisplay Shared page label display.
 * @return {boolean} Whether the address is shown.
 */
export const showsPagePath = ( pageLabelDisplay ) =>
	pageLabelDisplay !== 'title_only';

// An extra column placed between the label and the metric, about the row rather than its numbers.
const isLeadingExtraField = ( field ) => field?.position === 'before-metric';

const getVisibleFields = ( {
	supportsPageLabelToggle,
	metricKey,
	metricColumnIds = [],
	leadingFieldIds = [],
	extraFieldIds = [],
	extraMetricValueKey,
	isPhone = false,
} ) => [
	// A page list shows its title and address in the DataViews primary column instead.
	...( supportsPageLabelToggle ? [] : [ LABEL_FIELD ] ),
	// Columns about the row itself (its author) come before the numbers. On a phone only one column
	// fits next to the label: it is the main number, and these ones come last.
	...( isPhone ? [] : leadingFieldIds ),
	metricKey,
	...metricColumnIds,
	...extraFieldIds,
	...( extraMetricValueKey ? [ extraMetricValueKey ] : [] ),
	...( isPhone ? leadingFieldIds : [] ),
];

/**
 * Visible columns of a report list: the columns saved by the user (`columnsStorageId`) or the
 * default ones. A page list has no label column: its title and address fill the primary column,
 * and the URL and Title columns saved by an earlier version are dropped.
 *
 * @param {Object}   options
 * @param {string}   options.columnsStorageId        Identifier of the saved columns.
 * @param {boolean}  options.supportsPageLabelToggle Whether the list shows pages (title and URL).
 * @param {string}   options.metricKey               Main metric field id.
 * @param {string[]} options.metricColumnIds         Change and series column ids, when shown.
 * @param {string[]} options.leadingFieldIds         Extra column ids shown before the metric.
 * @param {string[]} options.extraFieldIds           Extra column ids.
 * @param {string}   options.extraMetricValueKey     Extra metric field id, or empty.
 * @param {boolean}  options.hasOpenField            Whether the Open column exists.
 * @param {boolean}  options.isPhone                 Whether the list is read on a phone.
 * @return {string[]} Visible field ids.
 */
export const getInitialReportFields = ( {
	columnsStorageId,
	supportsPageLabelToggle,
	metricKey,
	metricColumnIds = [],
	leadingFieldIds = [],
	extraFieldIds = [],
	extraMetricValueKey,
	hasOpenField = false,
	isPhone = false,
} ) => {
	const defaultFields = getVisibleFields( {
		supportsPageLabelToggle,
		metricKey,
		metricColumnIds,
		leadingFieldIds,
		extraFieldIds,
		extraMetricValueKey,
		isPhone,
	} );

	// Same order and hiding rules as the field definitions of the list.
	return getInitialListColumns( columnsStorageId, defaultFields, [
		...( supportsPageLabelToggle
			? []
			: [ { id: LABEL_FIELD, enableHiding: false } ] ),
		...leadingFieldIds.map( ( id ) => ( { id } ) ),
		{ id: metricKey, enableHiding: false },
		...metricColumnIds.map( ( id ) => ( { id } ) ),
		...extraFieldIds.map( ( id ) => ( { id } ) ),
		...( extraMetricValueKey ? [ { id: extraMetricValueKey } ] : [] ),
		...( hasOpenField ? [ { id: 'open', enableHiding: false } ] : [] ),
	] );
};

const getDefaultItemLabel = ( item ) => item?.label || '';

/**
 * Report list (one label column and one or two metric columns) rendered with the WordPress
 * DataViews component: search, sort, page size, visible columns, server pagination and export.
 *
 * Shared by Free and Pro; the props are the ones of ReportTableCard.
 */
const ReportDataView = ( {
	title,
	// Card title shown in the toolbar row, when the list heads its card (see ListDataViews).
	cardTitle = '',
	labelHeader,
	range,
	endpoint,
	emptyLabel,
	emptyStateNoticeStatus,
	labelFallback,
	formatLabel,
	renderLabel,
	metricLabel = __( 'Page views', 'bimbeau-privacy-analytics' ),
	metricKey = 'hits',
	metricValueKey = 'hits',
	supportsPageLabelToggle = false,
	enableSearch = true,
	onRowClick,
	rowActionLabel,
	getRowHref,
	requestParams = {},
	showMetricTrend = false,
	// Narrow cards (dashboard): the change stays in the metric cell instead of its own column.
	inlineMetricChange = false,
	getComparisonKey,
	// Raw label of a row: the `label` of the endpoint by default.
	getItemLabel = getDefaultItemLabel,
	extraMetricLabel = '',
	extraMetricHelpText = '',
	extraMetricValueKey = '',
	formatExtraMetricValue,
	metricHelpText = '',
	// Format of the metric cells (an amount in a currency); plain numbers by default.
	formatMetricValue = formatNumber,
	metricFallbackValueKey = '',
	metricFallbackBadgeLabel = '',
	hideZeroPrimaryRows = false,
	exportReportKey = '',
	showOpenButton = true,
	metricSeriesKey = '',
	renderMetricAccessory,
	loadReferrerFavicons = false,
	maxDisplayedLabelCharacters = null,
	getRowClassName,
	footnote = '',
	// More columns after the metric: [ { id, label, getValue( item ), render( item, rows ), sortable } ],
	// `rows` being the raw items of the displayed page (a share bar scales to the largest one).
	// `position: 'before-metric'` puts the column between the label and the metric instead, for a
	// column about the row itself rather than about its numbers (the author of a page); such a
	// column is aligned to the start, like text.
	extraFields = [],
	// Search and sort by label in the browser, on the displayed label (formatLabel) and the raw label,
	// for endpoints that only know codes (countries: names are translated in the browser). Short
	// lists only.
	searchInBrowser = false,
	// Identifier of the saved columns; defaults to one per endpoint (`report_top-pages`).
	columnsStorageId = '',
	// Picture before the label: { label, render( item ), round }. The label then becomes the
	// DataViews title field and the picture its media field (shown or hidden from View options).
	mediaField = null,
	// Second line under the label: { label, render( item ) }, the DataViews description field.
	descriptionField = null,
	// Filters offered from the filter button, each one a filter-only field: [ { id, label, elements,
	// param } ] applied by the server (the selected value is sent as `param`), or [ { id, label,
	// elements, matches( item, value ) } ] applied in the browser, with `searchInBrowser` lists only.
	filterFields = [],
	// Summary card (dashboard): the first rows only, without search, filters, view options, export
	// nor pagination, and a short "View all" link to the full report at `viewAllHref`, named
	// `viewAllLabel` for assistive technologies ("See all pages").
	viewAllHref = '',
	viewAllLabel = '',
} ) => {
	registerDataViewsTranslations();

	const resolvedExtraMetricKey = extraMetricLabel ? extraMetricValueKey : '';
	const metricColumnIds = [
		...( showMetricTrend && ! inlineMetricChange ? [ CHANGE_FIELD ] : [] ),
		...( metricSeriesKey ? [ SERIES_FIELD ] : [] ),
	];
	const leadingFieldIds = extraFields
		.filter( isLeadingExtraField )
		.map( ( field ) => field.id );
	const [ pageLabelDisplay, setPageLabelDisplay ] =
		useSharedPageLabelDisplay();
	const resolvedColumnsStorageId =
		columnsStorageId ||
		`report_${ String( endpoint || '' ).replace( /^\/+/, '' ) }`;
	const requestedSearch = useRequestedListSearch(
		enableSearch && ! viewAllHref
	);
	const [ view, setView ] = useState( () => ( {
		type: 'table',
		page: 1,
		search: requestedSearch,
		filters: [],
		// Sort and items per page saved for the list, checked again by `getReportSortParams()`.
		...getInitialListView(
			resolvedColumnsStorageId,
			{ perPage: 10, sort: { field: metricKey, direction: 'desc' } },
			{ perPageSizes: DATAVIEWS_PER_PAGE_SIZES }
		),
		// A summary card has no pagination: the number of rows saved for it no longer applies.
		...( viewAllHref ? { perPage: SUMMARY_ROWS } : {} ),
		fields: getInitialReportFields( {
			columnsStorageId: resolvedColumnsStorageId,
			supportsPageLabelToggle,
			metricKey,
			metricColumnIds,
			leadingFieldIds,
			extraFieldIds: extraFields
				.filter( ( field ) => ! isLeadingExtraField( field ) )
				.map( ( field ) => field.id ),
			extraMetricValueKey: resolvedExtraMetricKey,
			hasOpenField: showOpenButton && typeof getRowHref === 'function',
			isPhone: isPhoneViewport(),
		} ),
		// Numbers are aligned to the end, with their header, so that digits line up.
		layout: {
			styles: {
				[ metricKey ]: { align: 'end' },
				[ CHANGE_FIELD ]: { align: 'end' },
				...Object.fromEntries(
					extraFields
						.filter( ( field ) => ! isLeadingExtraField( field ) )
						.map( ( field ) => [ field.id, { align: 'end' } ] )
				),
				...( resolvedExtraMetricKey
					? { [ resolvedExtraMetricKey ]: { align: 'end' } }
					: {} ),
			},
		},
	} ) );

	// A new range or report starts on the first page.
	useEffect( () => {
		setView( ( current ) => ( { ...current, page: 1 } ) );
	}, [ range.start, range.end, endpoint, requestParams.dimension, requestParams.page_path ] );

	const search = enableSearch ? String( view.search || '' ).trim() : '';
	const sortParams = getReportSortParams(
		view,
		metricKey,
		extraFields.filter( ( field ) => field.sortable ).map( ( field ) => field.id )
	);
	const filterParams = getReportFilterParams( view, filterFields );
	// Change and average time are ranked in the browser: the rows are asked for by the main metric,
	// descending, so the capped page holds the rows a ranking can keep (see `reportRanking`).
	const rankingField = getBrowserRankedFields( {
		showMetricTrend,
		inlineMetricChange,
		extraMetricKey: resolvedExtraMetricKey,
	} ).includes( view.sort?.field )
		? view.sort.field
		: '';
	const listParams = {
		...range,
		...requestParams,
		...( hideZeroPrimaryRows ? { exclude_zero: true } : {} ),
		...sortParams,
		...( rankingField ? { orderby: metricKey, order: 'desc' } : {} ),
		...filterParams,
		search,
	};
	const sortsByLabelInBrowser =
		searchInBrowser && view.sort?.field === LABEL_FIELD;
	const browserFilters = useMemo(
		() =>
			searchInBrowser
				? getActiveBrowserFilters( { filters: view.filters }, filterFields )
				: [],
		[ filterFields, searchInBrowser, view.filters ]
	);
	const isBrowserSearch =
		searchInBrowser &&
		( search !== '' || sortsByLabelInBrowser || browserFilters.length > 0 );
	// A browser search drops the server search; a ranking keeps it and only lifts the page size.
	const loadsAllRows = isBrowserSearch || Boolean( rankingField );
	const { data, isLoading, error } = useAdminEndpoint(
		endpoint,
		loadsAllRows
			? {
					...listParams,
					...( isBrowserSearch ? { search: '' } : {} ),
					page: 1,
					per_page: BROWSER_SEARCH_MAX_ITEMS,
			  }
			: { ...listParams, page: view.page, per_page: view.perPage },
		{ namespace: ADMIN_CONFIG?.settings?.restNamespace, keepPreviousData: true }
	);

	const comparisonRange = useMemo(
		() => ( showMetricTrend ? getPreviousRange( range ) : null ),
		[ showMetricTrend, range ]
	);
	const { data: comparisonData, isLoading: isComparisonLoading } =
		useAdminEndpoint(
			endpoint,
			{
				...( comparisonRange || {} ),
				...requestParams,
				page: 1,
				// Ranking by change needs a previous value for every row of the loaded page.
				per_page:
					rankingField === CHANGE_FIELD
						? BROWSER_SEARCH_MAX_ITEMS
						: 100,
				orderby: metricKey,
				order: 'desc',
				...filterParams,
				search,
			},
			{
				namespace: ADMIN_CONFIG?.settings?.restNamespace,
				enabled: showMetricTrend && Boolean( comparisonRange ),
				keepPreviousData: true,
			}
		);
	// The rows on screen stay until both periods have answered: a new value is never compared with
	// the previous value of another period. The very first rows do not wait for the comparison.
	const hasShownRows = useRef( false );
	useEffect( () => {
		if ( ! isLoading && data ) {
			hasShownRows.current = true;
		}
	}, [ data, isLoading ] );
	const isWaiting =
		isLoading ||
		( showMetricTrend && isComparisonLoading && hasShownRows.current );

	// Only the first rows of the previous period are loaded: a row missing from them had no value
	// only when they are the whole previous list; otherwise its previous value is unknown.
	const comparisonItemsCount = ( comparisonData?.items || [] ).length;
	const comparisonTotalItems = Number(
		comparisonData?.pagination?.totalItems ??
			comparisonData?.pagination?.total_items ??
			comparisonItemsCount
	);
	// Without a comparison response (request failed), every previous value stays unknown.
	const isComparisonComplete =
		Boolean( comparisonData ) && comparisonTotalItems <= comparisonItemsCount;

	const comparisonValuesByKey = useMemo( () => {
		const values = new Map();
		if ( ! showMetricTrend || isComparisonLoading ) {
			return values;
		}

		( comparisonData?.items || [] ).forEach( ( item ) => {
			const key =
				typeof getComparisonKey === 'function'
					? getComparisonKey( item )
					: getItemLabel( item );
			// An empty label is a real row (Direct in the referrer lists): compare it like the others.
			if ( typeof key === 'string' ) {
				values.set( key, Number( item?.[ metricValueKey ] || 0 ) );
			}
		} );

		return values;
	}, [
		comparisonData,
		getComparisonKey,
		getItemLabel,
		isComparisonLoading,
		metricValueKey,
		showMetricTrend,
	] );

	const browserSearchMatches = useMemo( () => {
		if ( ! isBrowserSearch ) {
			return null;
		}
		const needle = foldText( search );
		const getDisplayedLabel = ( item ) => {
			const rawLabel = decodeHtmlEntities( getItemLabel( item ) );
			return formatLabel ? formatLabel( rawLabel, item ) : rawLabel;
		};
		const matches = ( data?.items || [] ).filter(
			( item ) =>
				browserFilters.every( ( filter ) => filter.matches( item, filter.value ) ) &&
				[ decodeHtmlEntities( getItemLabel( item ) ), getDisplayedLabel( item ) ].some(
					( value ) => foldText( value ).includes( needle )
				)
		);
		if ( ! sortsByLabelInBrowser ) {
			return matches;
		}
		const direction = view.sort?.direction === 'asc' ? 1 : -1;

		return [ ...matches ].sort(
			( left, right ) =>
				direction *
				String( getDisplayedLabel( left ) ).localeCompare(
					String( getDisplayedLabel( right ) )
				)
		);
	}, [
		browserFilters,
		data,
		formatLabel,
		getItemLabel,
		isBrowserSearch,
		search,
		sortsByLabelInBrowser,
		view.sort?.direction,
	] );
	// Rows ordered by the ranked column, the ones it leaves out keeping the main metric order.
	const ranking = useMemo( () => {
		if ( ! rankingField ) {
			return null;
		}

		const items = browserSearchMatches || data?.items || [];
		const getMetricValue = ( item ) =>
			item?.[ metricValueKey ] !== undefined
				? item[ metricValueKey ] ?? 0
				: ( metricFallbackValueKey && item?.[ metricFallbackValueKey ] ) || 0;

		if ( rankingField === CHANGE_FIELD ) {
			if ( isComparisonLoading ) {
				return null;
			}

			const getPreviousValue = ( item ) => {
				const key =
					typeof getComparisonKey === 'function'
						? getComparisonKey( item )
						: getItemLabel( item );
				if ( comparisonValuesByKey.has( key ) ) {
					return comparisonValuesByKey.get( key );
				}

				return isComparisonComplete ? 0 : null;
			};

			return rankReportItems( {
				items,
				direction: view.sort?.direction,
				getMetricValue,
				getSortValue: ( item ) =>
					getChangeSortValue( getMetricValue( item ), getPreviousValue( item ) ),
				getThresholdValue: ( item ) =>
					getChangeThresholdValue(
						getMetricValue( item ),
						getPreviousValue( item )
					),
			} );
		}

		return rankReportItems( {
			items,
			direction: view.sort?.direction,
			getMetricValue,
			getSortValue: ( item ) =>
				getDurationSortValue( item?.[ rankingField ] ),
		} );
	}, [
		browserSearchMatches,
		comparisonValuesByKey,
		data,
		getComparisonKey,
		getItemLabel,
		isComparisonComplete,
		isComparisonLoading,
		metricFallbackValueKey,
		metricValueKey,
		rankingField,
		view.sort?.direction,
	] );

	const pagedItems = ranking?.items || browserSearchMatches;
	const rawItems = useMemo( () => {
		if ( pagedItems ) {
			const start = ( view.page - 1 ) * view.perPage;
			return pagedItems.slice( start, start + view.perPage );
		}

		return data?.items || [];
	}, [ pagedItems, data, view.page, view.perPage ] );
	const faviconsEnabled =
		loadReferrerFavicons &&
		normalizeBooleanSetting(
			ADMIN_CONFIG?.settings?.referrer_favicons_enabled,
			false
		);
	const favicons = useReferrerFavicons(
		rawItems.map( ( item ) => getItemLabel( item ) ),
		faviconsEnabled,
		rawItems.map( ( item ) => item?.favicon )
	);

	const rows = useMemo( () => {
		const labelCounts = new Map();
		const getPreviousValue = ( item ) => {
			if ( ! showMetricTrend || isComparisonLoading ) {
				return undefined;
			}
			const key =
				typeof getComparisonKey === 'function'
					? getComparisonKey( item )
					: getItemLabel( item );
			if ( comparisonValuesByKey.has( key ) ) {
				return comparisonValuesByKey.get( key );
			}

			return isComparisonComplete ? 0 : null;
		};

		return rawItems.map( ( item ) => {
			const rawLabel = decodeHtmlEntities( getItemLabel( item ) );
			const formattedLabel = formatLabel
				? formatLabel( rawLabel, item )
				: rawLabel;
			// Same identifier wherever the row is ranked, so that it can be followed when it moves.
			const occurrence = labelCounts.get( rawLabel ) || 0;
			labelCounts.set( rawLabel, occurrence + 1 );

			return {
				id: `${ rawLabel || '-' }${ occurrence ? `#${ occurrence }` : '' }`,
				item,
				label: formattedLabel || labelFallback,
				pageTitle: decodeHtmlEntities( item?.page_title || '' ),
				// A row keeps what it is compared with: while the next period loads, the rows on
				// screen still show the change and the scale of their own period.
				previousValue: getPreviousValue( item ),
				siblings: rawItems,
			};
		} );
	}, [
		comparisonValuesByKey,
		formatLabel,
		getComparisonKey,
		getItemLabel,
		isComparisonComplete,
		isComparisonLoading,
		labelFallback,
		rawItems,
		showMetricTrend,
	] );

	const seriesMaxValue = useMemo(
		() =>
			metricSeriesKey
				? getSeriesMaxValue(
						rawItems.map( ( item ) => item?.[ metricSeriesKey ] )
				  )
				: 0,
		[ metricSeriesKey, rawItems ]
	);

	const pagination = pagedItems
		? {
				totalItems: pagedItems.length,
				totalPages: Math.ceil( pagedItems.length / view.perPage ),
		  }
		: data?.pagination || {};
	const totalItems =
		Number( pagination.totalItems || pagination.total_items ) || rows.length;
	const totalPages = Math.max(
		1,
		Number( pagination.totalPages || pagination.total_pages ) || 1
	);

	// A shorter list (new search or range) can end before the current page.
	useEffect( () => {
		if ( ! isLoading && ! error && view.page > totalPages ) {
			setView( ( current ) => ( { ...current, page: totalPages } ) );
		}
	}, [ isLoading, error, totalPages, view.page ] );

	const fields = useMemo( () => {
		const renderRowLabel = ( row, fullLabel ) => {
			const visibleLabel = truncateDisplayedLabel(
				fullLabel,
				maxDisplayedLabelCharacters
			);
			const content = renderLabel
				? renderLabel(
						visibleLabel,
						row.item,
						row.item?.favicon ||
							favicons.get(
								normalizeReferrerHost( getItemLabel( row.item ) )
							),
						fullLabel
				  )
				: visibleLabel;
			const href = typeof getRowHref === 'function' ? getRowHref( row.item ) : '';
			const isActionable = typeof onRowClick === 'function';
			const rowClassName =
				typeof getRowClassName === 'function'
					? getRowClassName( row.item ) || ''
					: '';
			const label = <PageTitle title={ fullLabel }>{ content }</PageTitle>;
			const cell =
				! isActionable && ! href ? (
					label
				) : (
					<Button
						variant="link"
						href={ href || '#' }
						onClick={ ( event ) => {
							if ( ! isActionable ) {
								return;
							}

							event.preventDefault();
							onRowClick( row.item );
						} }
						className="bbpa-report-table__row-action bbpa-text-link"
						aria-label={ sprintf(
							/* translators: 1: Row action label, 2: Row label. */
							__( '%1$s: %2$s', 'bimbeau-privacy-analytics' ),
							rowActionLabel ||
								__( 'Open details', 'bimbeau-privacy-analytics' ),
							fullLabel
						) }
					>
						{ label }
					</Button>
				);

			return rowClassName ? (
				<span className={ rowClassName }>{ cell }</span>
			) : (
				cell
			);
		};

		// In a page list, the address is the second line under the title (DataViews description
		// field, shown or hidden from View options); a page without a title shows it as its title.
		const labelField = supportsPageLabelToggle
			? {
					id: LABEL_FIELD,
					label: __( 'URL', 'bimbeau-privacy-analytics' ),
					getValue: ( { item } ) => item.label,
					render: ( { item } ) =>
						item.pageTitle && item.pageTitle !== item.label ? (
							<span className="bbpa-report-table__description bbpa-report-table__description--path">
								{ item.label }
							</span>
						) : null,
					enableHiding: true,
					enableSorting: true,
					filterBy: false,
			  }
			: {
					id: LABEL_FIELD,
					label: labelHeader,
					getValue: ( { item } ) => item.label,
					render: ( { item } ) => renderRowLabel( item, item.label ),
					enableHiding: false,
					enableSorting: true,
					filterBy: false,
			  };
		const pageTitleField = {
			id: PAGE_TITLE_FIELD,
			label: __( 'Title', 'bimbeau-privacy-analytics' ),
			getValue: ( { item } ) => item.pageTitle || item.label,
			render: ( { item } ) =>
				renderRowLabel( item, item.pageTitle || item.label ),
			enableHiding: false,
			enableSorting: true,
			filterBy: false,
		};

		const getRowMetricValue = ( row ) =>
			row.item?.[ metricValueKey ] !== undefined
				? row.item[ metricValueKey ] ?? 0
				: ( metricFallbackValueKey && row.item?.[ metricFallbackValueKey ] ) ||
				  0;

		const renderChange = ( row ) => {
			if ( row.previousValue === undefined ) {
				return null;
			}

			return (
				<MetricTrend
					value={ getRowMetricValue( row ) }
					previousValue={ row.previousValue }
				/>
			);
		};

		const metricField = withHelp(
			{
				id: metricKey,
				label: metricLabel,
				type: 'integer',
				getValue: ( { item } ) => item.item?.[ metricValueKey ],
				render: ( { item: row } ) => {
					const hasPrimaryMetric =
						row.item?.[ metricValueKey ] !== undefined;
					const value = hasPrimaryMetric
						? row.item[ metricValueKey ] ?? 0
						: ( metricFallbackValueKey &&
								row.item?.[ metricFallbackValueKey ] ) ||
						  0;

					return (
						<div className="bbpa-report-table__metric">
							<span className="bbpa-report-table__metric-value">
								{ formatMetricValue( Number( value ) || 0 ) }
							</span>
							{ typeof renderMetricAccessory === 'function'
								? renderMetricAccessory( row.item, row )
								: null }
							{ showMetricTrend && inlineMetricChange
								? renderChange( row )
								: null }
							{ ! hasPrimaryMetric && metricFallbackBadgeLabel ? (
								<span className="components-badge is-info">
									{ metricFallbackBadgeLabel }
								</span>
							) : null }
						</div>
					);
				},
				enableHiding: false,
				enableSorting: true,
				filterBy: false,
			},
			metricHelpText
		);

		const changeField =
			showMetricTrend && ! inlineMetricChange
				? {
						id: CHANGE_FIELD,
						label: __( 'Change', 'bimbeau-privacy-analytics' ),
						render: ( { item: row } ) => renderChange( row ),
						enableHiding: true,
						// Ranked in the browser, like the extra metric (see `reportRanking`).
						enableSorting: true,
						filterBy: false,
				  }
				: null;

		const seriesField = metricSeriesKey
			? {
					id: SERIES_FIELD,
					label: __( 'Trend', 'bimbeau-privacy-analytics' ),
					render: ( { item: row } ) => {
						const series = row.item?.[ metricSeriesKey ];

						// One point (a single day) draws no trend.
						return Array.isArray( series ) && series.length > 1 ? (
							<MiniSparkline
								series={ series }
								maxValue={ seriesMaxValue }
								filled
								width={ 96 }
								height={ 24 }
							/>
						) : null;
					},
					enableHiding: true,
					enableSorting: false,
					filterBy: false,
			  }
			: null;

		const extraField = resolvedExtraMetricKey
			? withHelp(
					{
						id: resolvedExtraMetricKey,
						label: extraMetricLabel,
						getValue: ( { item } ) => item.item?.[ resolvedExtraMetricKey ],
						render: ( { item: row } ) => {
							const value = row.item?.[ resolvedExtraMetricKey ] ?? 0;

							return typeof formatExtraMetricValue === 'function'
								? formatExtraMetricValue( value )
								: value;
						},
						enableHiding: true,
						// The endpoints only sort by the label and the main metric: this column is
						// ranked in the browser (see `reportRanking`).
						enableSorting: true,
						filterBy: false,
					},
					extraMetricHelpText
			  )
			: null;

		const buildExtraField = ( field ) => ( {
			id: field.id,
			label: field.label,
			getValue: ( { item: row } ) => field.getValue( row.item ),
			render: ( { item: row } ) =>
				field.render
					? field.render( row.item, row.siblings )
					: field.getValue( row.item ),
			enableHiding: true,
			enableSorting: Boolean( field.sortable ),
			filterBy: false,
		} );
		const leadingExtraFields = extraFields
			.filter( isLeadingExtraField )
			.map( buildExtraField );
		const additionalFields = extraFields
			.filter( ( field ) => ! isLeadingExtraField( field ) )
			.map( buildExtraField );

		const pictureField = mediaField
			? {
					id: MEDIA_FIELD,
					label: mediaField.label,
					render: ( { item: row } ) => mediaField.render( row.item ),
					enableHiding: true,
					enableSorting: false,
					filterBy: false,
			  }
			: null;

		const subtitleField = descriptionField
			? {
					id: DESCRIPTION_FIELD,
					label: descriptionField.label,
					render: ( { item: row } ) => (
						<span className="bbpa-report-table__description">
							{ descriptionField.render( row.item ) }
						</span>
					),
					enableHiding: true,
					enableSorting: false,
					filterBy: false,
			  }
			: null;

		const openField =
			showOpenButton && typeof getRowHref === 'function'
				? {
						id: 'open',
						label: __( 'Open row', 'bimbeau-privacy-analytics' ),
						header: (
							<span className="screen-reader-text">
								{ __( 'Open row', 'bimbeau-privacy-analytics' ) }
							</span>
						),
						render: ( { item: row } ) => {
							const href = getRowHref( row.item );

							return href ? (
								<Button
									variant="secondary"
									size="compact"
									href={ href }
									className="bbpa-report-table__open-button"
								>
									{ __( 'Open', 'bimbeau-privacy-analytics' ) }
								</Button>
							) : null;
						},
						enableHiding: false,
						enableSorting: false,
						filterBy: false,
				  }
				: null;

		const filterOnlyFields = filterFields.map( ( filterField ) => ( {
			id: filterField.id,
			label: filterField.label,
			getValue: () => '',
			render: () => null,
			elements: filterField.elements || [],
			filterBy: { operators: [ 'is' ] },
			enableHiding: false,
			enableSorting: false,
		} ) );

		return [
			labelField,
			...( pictureField ? [ pictureField ] : [] ),
			...( subtitleField ? [ subtitleField ] : [] ),
			...( supportsPageLabelToggle ? [ pageTitleField ] : [] ),
			...leadingExtraFields,
			metricField,
			...( changeField ? [ changeField ] : [] ),
			...( seriesField ? [ seriesField ] : [] ),
			...additionalFields,
			...( extraField ? [ extraField ] : [] ),
			...( openField ? [ openField ] : [] ),
			...filterOnlyFields,
		];
	}, [
		extraFields,
		filterFields,
		inlineMetricChange,
		seriesMaxValue,
		extraMetricHelpText,
		extraMetricLabel,
		favicons,
		formatExtraMetricValue,
		formatMetricValue,
		getItemLabel,
		getRowClassName,
		getRowHref,
		labelHeader,
		maxDisplayedLabelCharacters,
		descriptionField,
		mediaField,
		metricFallbackBadgeLabel,
		metricFallbackValueKey,
		metricHelpText,
		metricKey,
		metricLabel,
		metricSeriesKey,
		metricValueKey,
		onRowClick,
		renderLabel,
		renderMetricAccessory,
		resolvedExtraMetricKey,
		rowActionLabel,
		showMetricTrend,
		showOpenButton,
		supportsPageLabelToggle,
	] );

	const viewFields =
		fields.some( ( field ) => field.id === 'open' ) &&
		! view.fields.includes( 'open' )
			? [ ...view.fields, 'open' ]
			: view.fields;
	// With a picture or a second line, they fill the DataViews primary column with the label. A page
	// list shows its title there, with its address underneath unless hidden from View options.
	let displayedView = { ...view, fields: viewFields };
	if ( supportsPageLabelToggle ) {
		displayedView = {
			...view,
			titleField: PAGE_TITLE_FIELD,
			descriptionField: LABEL_FIELD,
			showTitle: true,
			// A summary card shows the titles only, one line per row like the other cards.
			showDescription: ! viewAllHref && showsPagePath( pageLabelDisplay ),
			fields: viewFields.filter(
				( id ) => ! [ LABEL_FIELD, PAGE_TITLE_FIELD ].includes( id )
			),
		};
	} else if ( mediaField || descriptionField ) {
		displayedView = {
			...view,
			titleField: LABEL_FIELD,
			...( mediaField ? { mediaField: MEDIA_FIELD } : {} ),
			...( descriptionField ? { descriptionField: DESCRIPTION_FIELD } : {} ),
			fields: viewFields.filter(
				( id ) =>
					! [ LABEL_FIELD, MEDIA_FIELD, DESCRIPTION_FIELD ].includes( id )
			),
		};
	}

	const onChangeView = ( nextView ) => {
		// The address under the title is shown or hidden in every page list at once. A summary card
		// always hides it and has no view options: it never changes that choice.
		if (
			supportsPageLabelToggle &&
			! viewAllHref &&
			typeof nextView.showDescription === 'boolean' &&
			nextView.showDescription !== showsPagePath( pageLabelDisplay )
		) {
			setPageLabelDisplay( nextView.showDescription ? 'title' : 'title_only' );
		}

		const resetsPage =
			nextView.search !== view.search ||
			nextView.filters !== view.filters ||
			nextView.perPage !== view.perPage ||
			nextView.sort?.field !== view.sort?.field ||
			nextView.sort?.direction !== view.sort?.direction;

		setView( resetsPage ? { ...nextView, page: 1 } : nextView );
	};

	// Ranked columns say what the ranking left out: the rows under the threshold, and the rows
	// beyond the loaded ones on a list longer than one capped page.
	const rankingNotes = [];
	if ( ranking?.isThresholdApplied ) {
		rankingNotes.push(
			rankingField === CHANGE_FIELD
				? sprintf(
						/* translators: 1: Smallest value of the main metric in the previous period, 2: Name of the main metric column. */
						__(
							'Rows compared with fewer than %1$s %2$s are not ranked here.',
							'bimbeau-privacy-analytics'
						),
						formatNumber( MIN_METRIC_FOR_RANKING ),
						metricLabel
				  )
				: sprintf(
						/* translators: 1: Smallest value of the main metric, 2: Name of the main metric column. */
						__(
							'Rows under %1$s %2$s are not ranked here.',
							'bimbeau-privacy-analytics'
						),
						formatNumber( MIN_METRIC_FOR_RANKING ),
						metricLabel
				  )
		);
	}
	const loadedItemsCount = ( data?.items || [] ).length;
	const serverTotalItems = Number(
		data?.pagination?.totalItems ?? data?.pagination?.total_items ?? 0
	);
	if ( ranking && serverTotalItems > loadedItemsCount ) {
		rankingNotes.push(
			sprintf(
				/* translators: 1: Number of ranked rows, 2: Name of the main metric column. */
				__(
					'Ranking over the first %1$s rows by %2$s.',
					'bimbeau-privacy-analytics'
				),
				formatNumber( loadedItemsCount ),
				metricLabel
			)
		);
	}

	const emptyContent = emptyStateNoticeStatus ? (
		<BrandNotice status={ emptyStateNoticeStatus } isDismissible={ false }>
			<p>{ emptyLabel }</p>
		</BrandNotice>
	) : (
		<p className="bbpa-report-dataview__empty">{ emptyLabel }</p>
	);

	return (
		<div
			className={
				mediaField?.round
					? 'bbpa-report-dataview bbpa-report-dataview--round-media'
					: 'bbpa-report-dataview'
			}
		>
			<ListDataViews
				title={ cardTitle }
				controls={ ! viewAllHref }
				titleAction={
					viewAllHref ? (
						<Button
							variant="link"
							href={ viewAllHref }
							aria-label={ viewAllLabel || undefined }
							icon={ arrowRight }
							iconPosition="right"
							iconSize={ 16 }
							className="bbpa-dataviews-header__link"
						>
							{ __( 'View all', 'bimbeau-privacy-analytics' ) }
						</Button>
					) : null
				}
				notice={
					error ? (
						<DataState
							isLoading={ false }
							error={ error }
							isEmpty={ false }
							loadingLabel={ title }
						/>
					) : null
				}
				view={ displayedView }
				onChangeView={ onChangeView }
				columnsStorageId={ resolvedColumnsStorageId }
				fields={ fields }
				data={ error ? [] : rows }
				isLoading={ isWaiting }
				getItemId={ getRowId }
				paginationInfo={ { totalItems, totalPages } }
				defaultLayouts={ { table: {} } }
				search={ enableSearch }
				searchLabel={ __( 'Search', 'bimbeau-privacy-analytics' ) }
				config={ { perPageSizes: DATAVIEWS_PER_PAGE_SIZES } }
				empty={ emptyContent }
				header={
					exportReportKey ? (
						<ReportExportAction
							report={ exportReportKey }
							params={ listParams }
							totalItems={ totalItems }
						/>
					) : null
				}
			/>
			{ footnote || rankingNotes.length > 0 ? (
				<p className="bbpa-report-table__footnote bbpa-report-dataview__footnote">
					<FeatureIcon name="info" size={ 16 } />
					<span>
						{ [ footnote, ...rankingNotes ]
							.filter( Boolean )
							.join( ' ' ) }
					</span>
				</p>
			) : null }
		</div>
	);
};

export default ReportDataView;
