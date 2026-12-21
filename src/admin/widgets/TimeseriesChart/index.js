import { useCallback, useMemo, useRef, useState } from '@wordpress/element';
import { Button } from '@wordpress/components';
import { __, _n, sprintf } from '@wordpress/i18n';

import useAdminEndpoint from '../../api/useAdminEndpoint';
import BpaCard from '../../components/BpaCard';
import DataState from '../../components/DataState';
import SeriesChart from '../../components/SeriesChart';
import SeriesLegend from '../../components/SeriesChart/SeriesLegend';
import TooltipRow from '../../components/SeriesChart/TooltipRow';
import useBucketFormatter from '../../hooks/useBucketFormatter';
import {
	getPreviousRange,
	isSingleDayRange,
	toHourlyRange,
} from '../../lib/date';
import { formatNumber } from '../../lib/formatters';

const PAGE_VIEWS = {
	key: 'pageViews',
	label: __( 'Page views', 'bimbeau-privacy-analytics' ),
	count: ( value ) =>
		/* translators: %s: page views count. */
		_n(
			'%s page view',
			'%s page views',
			value,
			'bimbeau-privacy-analytics'
		),
};
const VISITORS = {
	key: 'visitors',
	label: __( 'Visitors', 'bimbeau-privacy-analytics' ),
	count: ( value ) =>
		/* translators: %s: visitors count. */
		_n( '%s visitor', '%s visitors', value, 'bimbeau-privacy-analytics' ),
};

/*
 * `current` is the strong curve, `secondary` the one beside it. The previous period is a single
 * grey line that follows the first curve still shown.
 */
const metricConfig = {
	overview: {
		current: PAGE_VIEWS,
		secondary: VISITORS,
		title: __(
			'Daily page views and visitors',
			'bimbeau-privacy-analytics'
		),
		ariaLabel: __(
			'Daily page views and visitors line chart',
			'bimbeau-privacy-analytics'
		),
	},
	pageViews: {
		current: PAGE_VIEWS,
		title: __( 'Daily page views', 'bimbeau-privacy-analytics' ),
		ariaLabel: __(
			'Daily page views line chart',
			'bimbeau-privacy-analytics'
		),
	},
	visits: {
		current: { ...VISITORS, key: 'visits' },
		title: __( 'Daily visitors', 'bimbeau-privacy-analytics' ),
		ariaLabel: __(
			'Daily visitors line chart',
			'bimbeau-privacy-analytics'
		),
	},
};

const getValues = ( items, key, length = items.length ) =>
	Array.from(
		{ length },
		( _, index ) => Number( items[ index ]?.[ key ] ) || 0
	);

const sum = ( values ) => values.reduce( ( total, value ) => total + value, 0 );

/**
 * Curves of the period, with the previous one in the background.
 *
 * Dragging along the curve isolates a few days: their total shows during the gesture, then the
 * chart zooms on them. The selection can be applied to the whole page.
 *
 * @param {Object}        props               Component props.
 * @param {Object}        props.range         Date range ({ start, end }).
 * @param {string}        props.metric        Key of `metricConfig`.
 * @param {Function|null} props.onRangeSelect Applies a period to the page ({ type, start, end }).
 */
const TimeseriesChart = ( {
	range,
	metric = 'pageViews',
	onRangeSelect = null,
} ) => {
	const config = metricConfig[ metric ] ?? metricConfig.pageViews;
	const [ hiddenSeries, setHiddenSeries ] = useState( [] );
	const [ selection, setSelection ] = useState( null );
	const isSingleDay = useMemo( () => isSingleDayRange( range ), [ range ] );
	const endpoint = isSingleDay
		? '/admin/timeseries/hour'
		: '/admin/timeseries/day';
	const previousRange = useMemo( () => getPreviousRange( range ), [ range ] );
	const requestRange = useMemo(
		() => ( isSingleDay ? toHourlyRange( range ) : range ),
		[ isSingleDay, range ]
	);
	const previousRequestRange = useMemo(
		() => ( isSingleDay ? toHourlyRange( previousRange ) : previousRange ),
		[ isSingleDay, previousRange ]
	);
	const current = useAdminEndpoint( endpoint, requestRange, {
		keepPreviousData: true,
	} );
	const previous = useAdminEndpoint( endpoint, previousRequestRange, {
		keepPreviousData: true,
		enabled: Boolean( previousRange ),
	} );
	const isLoading = current.isLoading || previous.isLoading;
	const error = current.error || previous.error;

	// Both periods change together: while one of them loads, the chart keeps the last pair.
	const loadedRef = useRef( null );
	if (
		! isLoading &&
		! error &&
		current.data &&
		( loadedRef.current?.data !== current.data ||
			loadedRef.current?.previousData !== previous.data )
	) {
		loadedRef.current = {
			data: current.data,
			previousData: previous.data,
			items: current.data.items ?? [],
			previousItems: previous.data?.items ?? [],
			isSingleDay,
			period: `${ range.start }/${ range.end }`,
		};
	}
	const loaded = loadedRef.current;
	// A zoom belongs to the period it was drawn on.
	const zoom = selection && selection.period === loaded?.period ? selection : null;

	const allItems = loaded?.items ?? [];
	const isWaiting = ! loaded;
	const isHourly = loaded ? loaded.isSingleDay : isSingleDay;
	const items = useMemo( () => {
		const from = zoom?.from ?? 0;

		return allItems.slice( from, ( zoom?.to ?? allItems.length ) + 1 );
	}, [ allItems, zoom ] );
	const previousItems = useMemo( () => {
		const from = zoom?.from ?? 0;

		return ( loaded?.previousItems ?? [] ).slice(
			from,
			from + items.length
		);
	}, [ items.length, loaded, zoom ] );

	const legend = [
		{ key: 'current', label: config.current.label },
		config.secondary && { key: 'secondary', label: config.secondary.label },
		{
			key: 'previous',
			label: __( 'Previous period', 'bimbeau-privacy-analytics' ),
		},
	].filter( Boolean );
	const isShown = ( key ) => ! hiddenSeries.includes( key );
	const anchorMetric =
		isShown( 'current' ) || ! config.secondary
			? config.current
			: config.secondary;
	const isSecondaryAnchor = anchorMetric === config.secondary;
	const isPreviousShown = isShown( 'previous' );

	const series = useMemo( () => {
		const isVisible = ( key ) => ! hiddenSeries.includes( key );

		return [
			{
				key: 'previous',
				className: 'bbpa-timeseries__line--previous',
				values: getValues(
					previousItems,
					anchorMetric.key,
					items.length
				),
				isDashed: true,
				isVisible: isVisible( 'previous' ),
			},
			config.secondary && {
				key: 'secondary',
				className: 'bbpa-timeseries__line--secondary',
				values: getValues( items, config.secondary.key ),
				isVisible: isVisible( 'secondary' ),
			},
			{
				key: 'current',
				className: 'bbpa-timeseries__line--current',
				values: getValues( items, config.current.key ),
				isMain: true,
				isVisible: isVisible( 'current' ),
			},
		].filter( Boolean );
	}, [ anchorMetric, config, hiddenSeries, items, previousItems ] );
	const labels = useMemo(
		() => items.map( ( item ) => item.bucket ),
		[ items ]
	);

	const formatBucket = useBucketFormatter( isHourly );

	const getSummary = useCallback(
		( index ) => {
			const item = items[ index ];
			const previousItem = previousItems[ index ];
			const date = formatBucket( item?.bucket, true );
			const read = ( source, key ) =>
				formatNumber( Number( source?.[ key ] ) || 0 );

			if ( config.secondary ) {
				return sprintf(
					/* translators: 1: formatted date, 2: current page views count, 3: current visitors count, 4: previous page views count, 5: previous visitors count */
					__(
						'%1$s: Page views %2$s, Visitors %3$s, Previous page views %4$s, Previous visitors %5$s',
						'bimbeau-privacy-analytics'
					),
					date,
					read( item, config.current.key ),
					read( item, config.secondary.key ),
					read( previousItem, config.current.key ),
					read( previousItem, config.secondary.key )
				);
			}

			const describe = ( source ) => {
				const value = Number( source?.[ config.current.key ] ) || 0;

				return sprintf(
					config.current.count( value ),
					formatNumber( value )
				);
			};

			return sprintf(
				/* translators: 1: formatted date, 2: current metric count, 3: previous metric count */
				__(
					'%1$s: Current %2$s, Previous %3$s',
					'bimbeau-privacy-analytics'
				),
				date,
				describe( item ),
				describe( previousItem )
			);
		},
		[ config, formatBucket, items, previousItems ]
	);

	const renderTooltip = ( index ) => {
		const read = ( source, key ) => Number( source[ index ]?.[ key ] ) || 0;
		const previousBucket = previousItems[ index ]?.bucket;
		const hasPrevious = isPreviousShown && Boolean( previousBucket );

		return (
			<>
				<div className="bbpa-timeseries__tooltip-date">
					{ formatBucket( items[ index ]?.bucket, true ) }
				</div>
				{ isShown( 'current' ) ? (
					<TooltipRow
						series="current"
						label={ config.current.label }
						value={ read( items, config.current.key ) }
						previous={
							hasPrevious
								? read( previousItems, config.current.key )
								: null
						}
					/>
				) : null }
				{ config.secondary && isShown( 'secondary' ) ? (
					<TooltipRow
						series="secondary"
						label={ config.secondary.label }
						value={ read( items, config.secondary.key ) }
						previous={
							hasPrevious
								? read( previousItems, config.secondary.key )
								: null
						}
					/>
				) : null }
				{ hasPrevious ? (
					<div className="bbpa-timeseries__tooltip-previous">
						{ sprintf(
							/* translators: 1: date of the previous period, 2: "214 page views". */
							__(
								'%1$s: %2$s',
								'bimbeau-privacy-analytics'
							),
							formatBucket( previousBucket, true ),
							sprintf(
								anchorMetric.count(
									read( previousItems, anchorMetric.key )
								),
								formatNumber(
									read( previousItems, anchorMetric.key )
								)
							)
						) }
					</div>
				) : null }
			</>
		);
	};

	const renderSelection = ( { from, to } ) => {
		const total = sum(
			getValues( items, anchorMetric.key ).slice( from, to + 1 )
		);
		const count = to - from + 1;

		return (
			<>
				<strong>
					{ sprintf(
						anchorMetric.count( total ),
						formatNumber( total )
					) }
				</strong>
				{ ', ' }
				{ sprintf(
					isHourly
						? /* translators: %s: number of hours. */
						  _n(
								'%s hour',
								'%s hours',
								count,
								'bimbeau-privacy-analytics'
						  )
						: /* translators: %s: number of days. */
						  _n(
								'%s day',
								'%s days',
								count,
								'bimbeau-privacy-analytics'
						  ),
					formatNumber( count )
				) }
			</>
		);
	};

	const zoomActions = zoom ? (
		<div className="bbpa-timeseries__zoom bbpa-rise">
			{ onRangeSelect && ! isHourly ? (
				<Button
					size="small"
					variant="secondary"
					onClick={ () =>
						onRangeSelect( {
							type: 'custom',
							start: items[ 0 ].bucket,
							end: items[ items.length - 1 ].bucket,
						} )
					}
				>
					{ __(
						'Apply to the whole page',
						'bimbeau-privacy-analytics'
					) }
				</Button>
			) : null }
			<Button
				size="small"
				variant="tertiary"
				onClick={ () => setSelection( null ) }
			>
				{ __( 'Whole period', 'bimbeau-privacy-analytics' ) }
			</Button>
		</div>
	) : null;

	const isEmpty = Boolean( loaded ) && allItems.length === 0;

	return (
		<BpaCard
			className="bbpa-timeseries-card"
			title={ config.title }
			headerActions={ zoomActions }
		>
			{ error || isEmpty ? (
				<DataState
					isLoading={ false }
					error={ error }
					isEmpty={ ! error }
					emptyLabel={ __(
						'No data available for this period.',
						'bimbeau-privacy-analytics'
					) }
				/>
			) : (
				<div
					className={ `bbpa-timeseries bbpa-timeseries--${ metric }${
						isSecondaryAnchor ? ' is-secondary-anchor' : ''
					} bbpa-refreshing${
						isLoading && loaded ? ' is-refreshing' : ''
					}` }
					aria-busy={ isLoading }
				>
					<SeriesLegend
						items={ legend }
						hidden={ hiddenSeries }
						onChange={ setHiddenSeries }
					/>
					<SeriesChart
						ariaLabel={ config.ariaLabel }
						series={ series }
						labels={ labels }
						isWaiting={ isWaiting }
						formatLabel={ formatBucket }
						formatValue={ formatNumber }
						getSummary={ getSummary }
						renderTooltip={ renderTooltip }
						renderSelection={ renderSelection }
						onSelect={ ( { from, to } ) =>
							setSelection( {
								period: loaded.period,
								from: ( zoom?.from ?? 0 ) + from,
								to: ( zoom?.from ?? 0 ) + to,
							} )
						}
					/>
					{ isWaiting ? (
						<span className="screen-reader-text" role="status">
							{ __(
								'Loading chart…',
								'bimbeau-privacy-analytics'
							) }
						</span>
					) : null }
				</div>
			) }
		</BpaCard>
	);
};

export default TimeseriesChart;
