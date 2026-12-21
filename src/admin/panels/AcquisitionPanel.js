import { useCallback, useEffect, useMemo, useRef, useState } from '@wordpress/element';
import { filterSortAndPaginate } from '@wordpress/dataviews';
import ListDataViews, {
	getInitialListView,
	resolveListColumns,
} from '../components/ListDataViews';
import { getStoredListColumns } from '../lib/storage';
import { __, _n, sprintf } from '@wordpress/i18n';
import {
	LuBadgeDollarSign,
	LuChevronRight,
	LuCircleHelp,
	LuLink,
	LuMail,
	LuMegaphone,
	LuMousePointerClick,
	LuSearch,
	LuShare2,
	LuSparkles,
} from 'react-icons/lu';

import DataState from '../components/DataState';
import BottomSheet from '../components/BottomSheet';
import BpaCard from '../components/BpaCard';
import ChannelDetails, { ChannelDetailsContent } from '../components/ChannelDetails';
import useDetailsLayout from '../components/ChannelDetails/useDetailsLayout';
import MetricTrend from '../components/MetricTrend';
import ShareBar from '../components/ShareBar';
import ReportExportAction from '../components/ReportExportAction';
import { ADMIN_CONFIG } from '../constants';
import useKeptEndpoint from '../hooks/useKeptEndpoint';
import useMediaQuery from '../hooks/useMediaQuery';
import usePairedRequests from '../hooks/usePairedRequests';
import { getPreviousRange, getRangeFromSelection } from '../lib/date';
import { formatNumber } from '../lib/formatters';
import { CHANNEL_LABELS, getChannelLabel } from '../lib/channelLabels';
import { getChannelSources } from '../lib/channelSources';
import { registerDataViewsTranslations } from '../lib/dataviewsTranslations';
import { PHONE_QUERY } from '../lib/viewport';


const CHANNEL_ICONS = {
	direct: LuMousePointerClick,
	'organic-search': LuSearch,
	'ai-assistants': LuSparkles,
	'paid-search': LuBadgeDollarSign,
	referrals: LuLink,
	'paid-social': LuShare2,
	'organic-social': LuShare2,
	email: LuMail,
	'other-campaigns': LuMegaphone,
	other: LuCircleHelp,
};

const ACQUISITION_COLUMNS_STORAGE_ID = 'acquisition_channels';
const CHANNEL_DETAILS_ID = 'bbpa-acquisition-channel-details';
// Referring sites loaded to list the sources of a channel (the maximum page size of the route).
const CHANNEL_SOURCES_LIMIT = 1000;

const ACQUISITION_PER_PAGE_SIZES = [ 10, 20, 50 ];

const DEFAULT_VIEW = {
	type: 'table',
	page: 1,
	perPage: 20,
	search: '',
	sort: { field: 'visits', direction: 'desc' },
	filters: [],
	fields: [ 'visits', 'change', 'share' ],
	titleField: 'channel',
	// Numbers are aligned to the end, with their header, so that digits line up.
	layout: {
		styles: {
			visits: { align: 'end' },
			change: { align: 'end' },
			share: { align: 'end' },
			orders: { align: 'end' },
			revenue: { align: 'end' },
			conversion_rate: { align: 'end' },
		},
	},
};

const ChannelLabel = ( { item } ) => {
	const Icon = CHANNEL_ICONS[ item.key ] || LuCircleHelp;

	return (
		<span className="bbpa-channel-label">
			<Icon aria-hidden="true" focusable="false" />
			{ item.label }
		</span>
	);
};

/**
 * Acquisition channels report: one row per channel (all channels fit on one page), sorted in
 * the browser, rendered with the WordPress DataViews component.
 *
 * @param {Object} props                Component props.
 * @param {Object} props.rangeSelection Selected range.
 */
const AcquisitionPanel = ( { rangeSelection } ) => {
	registerDataViewsTranslations();

	const range = useMemo(
		() => getRangeFromSelection( rangeSelection ),
		[ rangeSelection ]
	);
	const previousRange = useMemo( () => getPreviousRange( range ), [ range ] );
	// Saved columns: the optional WooCommerce columns are not known yet on the first render, so
	// their saved place and visibility are kept as they are.
	const [ storedColumns ] = useState( () =>
		getStoredListColumns( ACQUISITION_COLUMNS_STORAGE_ID )
	);
	const [ view, setView ] = useState( () => ( {
		...getInitialListView( ACQUISITION_COLUMNS_STORAGE_ID, DEFAULT_VIEW, {
			perPageSizes: ACQUISITION_PER_PAGE_SIZES,
		} ),
		fields: storedColumns
			? resolveListColumns(
					storedColumns,
					DEFAULT_VIEW.fields,
					[
						{ id: 'channel' },
						{ id: 'visits', enableHiding: false },
						{ id: 'change' },
						{ id: 'share' },
						...storedColumns.fields
							.filter( ( id ) => ! DEFAULT_VIEW.fields.includes( id ) )
							.map( ( id ) => ( { id } ) ),
					]
			  )
			: DEFAULT_VIEW.fields,
	} ) );
	// Optional columns (WooCommerce) are shown by default; these ones were hidden by the user.
	const [ hiddenOptionalFields, setHiddenOptionalFields ] = useState(
		() => storedColumns?.hidden || []
	);

	// Channel whose details are open, if any.
	const [ selectedKey, setSelectedKey ] = useState( null );
	const requestOptions = { namespace: ADMIN_CONFIG?.settings?.restNamespace };
	const current = useKeptEndpoint( '/acquisition-channels', range, requestOptions );
	const comparison = useKeptEndpoint( '/acquisition-channels', previousRange, requestOptions );
	let sales = null;
	
	// The sources of every channel come from one request on the referring sites of the range,
	// sent once a channel other than Direct is opened and kept while another channel is opened.
	const [ hasOpenedSources, setHasOpenedSources ] = useState( false );
	useEffect( () => {
		if ( selectedKey && selectedKey !== 'direct' ) {
			setHasOpenedSources( true );
		}
	}, [ selectedKey ] );
	const sourcesParams = {
		page: 1,
		per_page: CHANNEL_SOURCES_LIMIT,
		orderby: 'visits',
		order: 'desc',
	};
	const sourcesOptions = { ...requestOptions, enabled: hasOpenedSources };
	const currentSources = useKeptEndpoint(
		'/referrer-sources',
		{ ...range, ...sourcesParams },
		sourcesOptions
	);
	// Same referring sites over the previous period, for the trend of each source.
	const previousSources = useKeptEndpoint(
		'/referrer-sources',
		{ ...previousRange, ...sourcesParams },
		sourcesOptions
	);
	// Everything on the screen changes together: a channel is never compared with the visits, divided
	// by the orders or detailed with the sources of another period.
	const isListRefreshing =
		current.isRefreshing || comparison.isRefreshing || Boolean( sales?.isRefreshing );
	const areSourcesRefreshing =
		currentSources.isRefreshing || previousSources.isRefreshing;
	const shown = usePairedRequests( current, {
		data: { comparison: comparison.data, sales },
		isLoading:
			comparison.isLoading ||
			isListRefreshing ||
			( Boolean( selectedKey ) && areSourcesRefreshing ),
	} );
	const shownSources = usePairedRequests( currentSources, {
		data: previousSources.data,
		isLoading: previousSources.isLoading || areSourcesRefreshing || isListRefreshing,
	} );
	const { error } = current;
	const { data, isLoading } = shown;
	const comparisonData = shown.previousData?.comparison || null;

	const rows = useMemo(
		() =>
			( data?.items || [] ).map( ( item ) => ( {
				key: item.key || '',
				label: getChannelLabel( item.key || item.channel ),
				visits: Number( item.visits || 0 ),
				share: Number( item.share || 0 ),
			} ) ),
		[ data ]
	);
	const comparisonByKey = useMemo( () => {
		const values = new Map();
		( comparisonData?.items || [] ).forEach( ( item ) => {
			values.set( item?.key || '', Number( item?.visits || 0 ) );
		} );

		return values;
	}, [ comparisonData ] );
	const total = Number( data?.total || 0 );

	const isPhone = useMediaQuery( PHONE_QUERY );
	// A channel without visits in a new period keeps its details open, on zero.
	const selectedIndex = rows.findIndex( ( row ) => row.key === selectedKey );
	const selectedRow = useMemo( () => {
		if ( ! selectedKey || error ) {
			return null;
		}
		return rows[ selectedIndex ]
			? { ...rows[ selectedIndex ], index: selectedIndex }
			: {
					key: selectedKey,
					label: getChannelLabel( selectedKey ),
					visits: 0,
					share: 0,
					index: rows.length,
			  };
	}, [ error, rows, selectedIndex, selectedKey ] );
	// The panel keeps its last channel while it leaves.
	const [ panelRow, setPanelRow ] = useState( null );
	const explorerRef = useRef( null );
	const detailsRef = useRef( null );
	const { data: sourcesData, previousData: previousSourcesData } = shownSources;
	const isSourcesLoading = shownSources.isLoading;
	const sourcesError = currentSources.error;
	const detailsRow = selectedRow || panelRow;
	const detailsKey = detailsRow?.key;
	const selectedSources = useMemo( () => {
		const sources = getChannelSources( sourcesData?.items, detailsKey );
		if ( ! previousSourcesData ) {
			return sources;
		}
		const previousByDomain = new Map(
			getChannelSources( previousSourcesData.items, detailsKey ).map(
				( source ) => [ source.domain, source.visits ]
			)
		);
		// A source missing from the previous rows had no visit only when they are the whole list.
		const previousItemsCount = ( previousSourcesData.items || [] ).length;
		const isPreviousComplete =
			Number( previousSourcesData.pagination?.totalItems ?? previousItemsCount ) <=
			previousItemsCount;

		return sources.map( ( source ) => {
			let previousVisits = isPreviousComplete ? 0 : null;
			if ( previousByDomain.has( source.domain ) ) {
				previousVisits = previousByDomain.get( source.domain );
			}

			return { ...source, previousVisits };
		} );
	}, [ sourcesData, previousSourcesData, detailsKey ] );
	const isSourcesPartial =
		Number( sourcesData?.pagination?.totalItems || 0 ) >
		( sourcesData?.items || [] ).length;

	// The channel name is a native button: DataViews keeps it clickable from the keyboard, and
	// `aria-pressed` tells which channel is shown in the detail panel.
	const renderChannelButton = ( { item, className, children } ) => (
		<button
			type="button"
			className={ `${ className || '' } bbpa-acquisition__channel-button` }
			aria-pressed={ item.key === selectedKey }
			aria-controls={
				item.key === selectedKey && ! isPhone ? CHANNEL_DETAILS_ID : undefined
			}
			data-bbpa-channel={ item.key }
			onClick={ () => toggleChannel( item.key ) }
		>
			{ children }
			<LuChevronRight
				className="bbpa-acquisition__channel-chevron"
				aria-hidden="true"
				focusable="false"
			/>
		</button>
	);
	let ecommerceFields = [];
	

	const fields = [
		{
			id: 'channel',
			label: __( 'Channel', 'bimbeau-privacy-analytics' ),
			getValue: ( { item } ) => item.label,
			render: ChannelLabel,
			// Filtered and searched in the browser, among the channels of the period. Before they
			// arrive, the known channels keep the filter button in its place.
			elements: ( rows.length > 0
				? rows.map( ( row ) => row.label )
				: Object.values( CHANNEL_LABELS )
			).map( ( label ) => ( { value: label, label } ) ),
			filterBy: { operators: [ 'isAny' ] },
			enableGlobalSearch: true,
			enableHiding: false,
			enableSorting: true,
		},
		{
			id: 'visits',
			label: __( 'Visits', 'bimbeau-privacy-analytics' ),
			type: 'integer',
			getValue: ( { item } ) => item.visits,
			render: ( { item } ) => (
				<span className="bbpa-report-table__metric-value">
					{ formatNumber( item.visits ) }
				</span>
			),
			enableHiding: false,
			enableSorting: true,
			filterBy: false,
		},
		{
			id: 'change',
			label: __( 'Change', 'bimbeau-privacy-analytics' ),
			// Every channel of the previous period is loaded: a missing channel had no visit.
			render: ( { item } ) =>
				! comparisonData ? null : (
					<MetricTrend
						value={ item.visits }
						previousValue={ comparisonByKey.get( item.key ) ?? 0 }
					/>
				),
			enableHiding: true,
			enableSorting: false,
			filterBy: false,
		},
		{
			id: 'share',
			label: __( 'Traffic share', 'bimbeau-privacy-analytics' ),
			type: 'number',
			getValue: ( { item } ) => item.share,
			render: ( { item } ) => (
				<ShareBar value={ item.share } shares={ rows.map( ( row ) => row.share ) } />
			),
			enableSorting: true,
			filterBy: false,
		},
		...ecommerceFields,
	];
	const optionalFieldIds = ecommerceFields.map( ( field ) => field.id );
	const fieldIds = fields.map( ( field ) => field.id );
	const visibleFields = [
		...view.fields.filter( ( id ) => fieldIds.includes( id ) ),
		...optionalFieldIds.filter(
			( id ) =>
				! view.fields.includes( id ) && ! hiddenOptionalFields.includes( id )
		),
	];
	const { data: shownRows, paginationInfo } = filterSortAndPaginate(
		rows,
		{ ...view, fields: visibleFields },
		fields
	);

	// Columns that may leave the table while the details are open: the last ones first, then the
	// change and the share, which the details also tell. Columns count from 1, the channel.
	const hideOrder = [
		...visibleFields.filter( ( id ) => ! DEFAULT_VIEW.fields.includes( id ) ).reverse(),
		'change',
		'share',
	]
		.filter( ( id ) => visibleFields.includes( id ) )
		.map( ( id ) => visibleFields.indexOf( id ) + 2 );
	const isPanelOpen = Boolean( selectedRow ) && ! isPhone;
	const { hiddenColumns, holdLayout } = useDetailsLayout( {
		rootRef: explorerRef,
		isOpen: isPanelOpen,
		hideOrder,
		content: `${ visibleFields.join() }|${ shownRows
			.map( ( row ) => `${ row.key }:${ row.visits }` )
			.join() }`,
		onClosed: () => setPanelRow( null ),
	} );
	const hiddenFields = hiddenColumns.map( ( column ) => visibleFields[ column - 2 ] );
	// The figures that left the table are told in the details of the channel (the change is there as
	// a difference). On a phone the end of the table is out of the screen: the sheet tells them all.
	const detailsFigures = detailsRow
		? fields
				.filter(
					( { id } ) =>
						! [ 'channel', 'visits', 'change' ].includes( id ) &&
						( isPhone ? visibleFields : hiddenFields ).includes( id )
				)
				.map( ( { id, label, render: Figure } ) => ( {
					id,
					label,
					content: <Figure item={ detailsRow } />,
				} ) )
		: [];

	const selectChannel = ( key ) => {
		const row = rows.find( ( item ) => item.key === key );
		holdLayout();
		setSelectedKey( key );
		setPanelRow( row ? { ...row, index: rows.indexOf( row ) } : null );
	};
	const closeDetails = useCallback( () => {
		const key = selectedKey;
		holdLayout();
		setPanelRow( selectedRow );
		setSelectedKey( null );
		// Focus goes back to the row that opened the details.
		const rowButton = Array.from(
			explorerRef.current?.querySelectorAll( '[data-bbpa-channel]' ) || []
		).find( ( element ) => element.dataset.bbpaChannel === key );
		rowButton?.focus( { preventScroll: true } );
	}, [ holdLayout, selectedKey, selectedRow ] );
	const toggleChannel = ( key ) =>
		key === selectedKey ? closeDetails() : selectChannel( key );

	// The details take the focus when they open; choosing another channel leaves it on its row.
	useEffect( () => {
		if ( isPanelOpen ) {
			detailsRef.current?.focus( { preventScroll: true } );
		}
	}, [ isPanelOpen ] );

	// Escape closes the details from the list or from the panel. The listener is on the element: the
	// menus of the list are drawn elsewhere in the page and keep their own Escape.
	useEffect( () => {
		const explorer = explorerRef.current;
		if ( ! explorer || ! isPanelOpen ) {
			return undefined;
		}
		const onKeyDown = ( event ) => {
			if (
				event.key === 'Escape' &&
				! event.defaultPrevented &&
				! event.target.closest( 'input' )
			) {
				event.stopPropagation();
				closeDetails();
			}
		};
		explorer.addEventListener( 'keydown', onKeyDown );

		return () => explorer.removeEventListener( 'keydown', onKeyDown );
	}, [ closeDetails, isPanelOpen ] );

	const detailsProps = {
		channel: detailsRow,
		previousVisits: comparisonData ? comparisonByKey.get( detailsKey ) ?? 0 : null,
		figures: detailsFigures,
		sources: selectedSources,
		isLoading:
			! sourcesData && ! sourcesError && ( isSourcesLoading || ! hasOpenedSources ),
		isRefreshing: ( isLoading && Boolean( data ) ) || ( isSourcesLoading && Boolean( sourcesData ) ),
		error: sourcesError,
		isPartial: isSourcesPartial,
	};

	const onChangeView = ( nextView ) => {
		const nextFields = nextView.fields || [];
		setHiddenOptionalFields(
			optionalFieldIds.filter( ( id ) => ! nextFields.includes( id ) )
		);
		setView( {
			...nextView,
			// A new search or filter starts on the first page.
			page:
				nextView.search !== view.search || nextView.filters !== view.filters
					? 1
					: nextView.page,
			// Saved optional columns not loaded yet keep their place for when they are.
			fields: [
				...nextFields,
				...view.fields.filter(
					( id ) => ! fieldIds.includes( id ) && ! nextFields.includes( id )
				),
			],
		} );
	};

	return (
		<div className="bbpa-report-panel">
			<BpaCard className="bbpa-dataviews-card" bodyClassName="bbpa-listing-region bbpa-dataviews">
				<div
					ref={ explorerRef }
					className={ `bbpa-acquisition-explorer${
						isPanelOpen ? ' has-channel-details' : ''
					}` }
				>
					<div className="bbpa-report-dataview bbpa-report-dataview--acquisition">
						<ListDataViews
							title={ __( 'Acquisition channels', 'bimbeau-privacy-analytics' ) }
							notice={
								error ? (
									<DataState isLoading={ false } error={ error } isEmpty={ false } />
								) : null
							}
							view={ { ...view, fields: visibleFields } }
							onChangeView={ onChangeView }
							columnsStorageId={ ACQUISITION_COLUMNS_STORAGE_ID }
							fields={ fields }
							data={ error ? [] : shownRows }
							isLoading={ isLoading }
							getItemId={ ( item ) => item.key || item.label }
							isItemClickable={ ( item ) => Boolean( item.key ) }
							renderItemLink={ renderChannelButton }
							paginationInfo={ paginationInfo }
							defaultLayouts={ { table: {} } }
							searchLabel={ __( 'Search channels', 'bimbeau-privacy-analytics' ) }
							config={ { perPageSizes: ACQUISITION_PER_PAGE_SIZES } }
							empty={
								<p className="bbpa-report-dataview__empty">
									{ __(
										'No acquisition channel data is available for this period.',
										'bimbeau-privacy-analytics'
									) }
								</p>
							}
							header={
								<ReportExportAction
									report="acquisition-channels"
									params={ range }
									totalItems={ rows.length }
								/>
							}
						/>
						{ ! error && rows.length > 0 ? (
							<div className="bbpa-dataviews__footer">
								<p className="description">
									{ sprintf(
										/* translators: %s: Total visits in the selected range. */
										__( 'Total visits: %s', 'bimbeau-privacy-analytics' ),
										formatNumber( total )
									) }
								</p>
								<p className="description">
									{ hiddenFields.length > 0
										? __(
												'Some columns are hidden while the details are open.',
												'bimbeau-privacy-analytics'
										  )
										: __(
												'Select a channel to see where its visits come from.',
												'bimbeau-privacy-analytics'
										  ) }
								</p>
								{  }
							</div>
						) : null }
					</div>
					{ detailsRow && ! isPhone ? (
						<div className="bbpa-acquisition-explorer__details">
							<ChannelDetails
								{ ...detailsProps }
								ref={ detailsRef }
								id={ CHANNEL_DETAILS_ID }
								onClose={ closeDetails }
							/>
						</div>
					) : null }
				</div>
			</BpaCard>
			{ selectedRow && isPhone ? (
				<BottomSheet
					title={ selectedRow.label }
					className="bbpa-channel-details-sheet"
					onClose={ () => {
						setSelectedKey( null );
						setPanelRow( null );
					} }
				>
					{ () => <ChannelDetailsContent { ...detailsProps } /> }
				</BottomSheet>
			) : null }
			{  }
		</div>
	);
};

export default AcquisitionPanel;
