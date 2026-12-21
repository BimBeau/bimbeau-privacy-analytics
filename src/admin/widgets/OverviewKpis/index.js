import { __, sprintf } from '@wordpress/i18n';
import { Card, CardBody } from '@wordpress/components';

import useAdminEndpoint from '../../api/useAdminEndpoint';
import DataState from '../../components/DataState';
import KpiBand from '../../components/KpiBand';
import { ADMIN_CONFIG, isPanelEnabled } from '../../constants';
import { getAdminPanelUrl } from '../../lib/adminUrls';
import {
	calculateChangePercent,
	formatTrendPercent,
	formatClockDurationMetricValue,
	formatCompactMetricValue,
	formatNumber,
	formatRatioMetricValue,
} from '../../lib/formatters';

// From here on the full number no longer fits its column: it switches to "1.2M".
const COMPACT_FROM = 1000000;

/**
 * Full value of a count, shortened only when it is too long for its column.
 *
 * @param {number} value Count.
 * @return {string} Formatted count.
 */
const formatCount = ( value ) =>
	value >= COMPACT_FROM
		? formatCompactMetricValue( value )
		: formatNumber( Math.max( 0, Math.round( value ) ) );

/**
 * Number of robots seen in the range: the item count of the Robots list of the
 * Visitors report (bot visitor rows whose last activity is in the range).
 *
 * @param {Object|null} data /visitors response for visitor_type=bot.
 * @return {number} Robots count, 0 when unknown.
 */
export const getRobotsCount = ( data ) => {
	const totalItems = Number( data?.pagination?.totalItems );

	return Number.isFinite( totalItems ) && totalItems > 0
		? Math.floor( totalItems )
		: 0;
};

/**
 * Average page views per visit. One visitor can come back several times in the period, so the
 * divisor is the number of visits; the visitors stand in for it only when no visit is reported.
 *
 * @param {Object} totals Overview totals of a period.
 * @return {number} Page views per visit.
 */
const getPagesPerVisit = ( totals ) =>
	( Number( totals?.pageViews ) || 0 ) /
	Math.max( 1, Number( totals?.visits ) || Number( totals?.visitors ) || 0 );

/**
 * Change against the previous period: its text, its direction and its colour. The colour follows
 * the displayed change, so "0%" is never red or green.
 *
 * @param {number}      value      Current value.
 * @param {number|null} comparison Value of the previous period, or null when unknown.
 * @return {{label: string, status: string, icon: string}|null} Change, or null when unknown.
 */
const getChange = ( value, comparison ) => {
	const changePercent = calculateChangePercent(
		value,
		comparison === null || comparison === undefined
			? null
			: Number( comparison )
	);
	const label = formatTrendPercent( changePercent );
	if ( label === null ) {
		return null;
	}

	const displayedChange = Math.round( changePercent * 10 ) / 10;
	if ( displayedChange > 0 ) {
		return { label, status: 'success', icon: 'trendingUp' };
	}

	return displayedChange < 0
		? { label, status: 'error', icon: 'trendingDown' }
		: { label, status: 'warning', icon: '' };
};

/**
 * Indicators of the period in one band: a single card, one column per indicator.
 *
 * Each column links to its report. The frame and the labels are there from the start; the numbers
 * roll to their value when the period is loaded, and to the next one when it changes.
 *
 * @param {Object} props       Component props.
 * @param {Object} props.range Date range ({ start, end }).
 */
const OverviewKpis = ( { range } ) => {
	// The numbers stay while the next period loads, so they roll from one value to the other.
	const { data, isLoading, error } = useAdminEndpoint( '/overview', range, {
		namespace: ADMIN_CONFIG?.settings?.restNamespace,
		keepPreviousData: true,
	} );
	// Robots are excluded from every statistic; the help of the Visitors indicator
	// says how many were detected, from the Robots list of the Visitors report.
	const { data: robotsData } = useAdminEndpoint(
		'/visitors',
		{
			...range,
			visitor_type: 'bot',
			page: 1,
			per_page: 1,
		},
		{
			namespace: ADMIN_CONFIG?.settings?.restNamespace,
			enabled: isPanelEnabled( 'visitors' ),
		}
	);
	const robotsCount = isPanelEnabled( 'visitors' )
		? getRobotsCount( robotsData )
		: 0;
	const overview = data?.overview || null;
	const comparisonOverview = data?.comparison?.overview || null;

	if ( error || ( ! isLoading && ! overview ) ) {
		return (
			<Card className="bbpa-kpi-band bbpa-kpi-band--status">
				<CardBody>
					<DataState
						isLoading={ false }
						error={ error }
						isEmpty={ ! error }
						emptyLabel={ __(
							'No overview metrics available.',
							'bimbeau-privacy-analytics'
						) }
					/>
				</CardBody>
			</Card>
		);
	}

	const indicators = [
		{
			key: 'visits',
			label: __( 'Visitors', 'bimbeau-privacy-analytics' ),
			help:
				robotsCount > 0
					? sprintf(
							/* translators: %s: number of robots detected in the selected period. */
							__(
								'Human visitors only. The robots detected in this period (%s) are excluded from all statistics.',
								'bimbeau-privacy-analytics'
							),
							formatNumber( robotsCount )
					  )
					: __(
							'Visitors correspond to bounded visitor activity rows in the selected period.',
							'bimbeau-privacy-analytics'
					  ),
			value: overview?.visitors,
			comparison: comparisonOverview?.visitors,
			href: getAdminPanelUrl( 'visitors' ),
		},
		isPanelEnabled( 'top-pages' ) && {
			key: 'pageViews',
			label: __( 'Page views', 'bimbeau-privacy-analytics' ),
			value: overview?.pageViews,
			comparison: comparisonOverview?.pageViews,
			href: getAdminPanelUrl( 'top-pages' ),
		},
		isPanelEnabled( 'referrers' ) && {
			key: 'uniqueReferrers',
			label: __( 'Referring sites', 'bimbeau-privacy-analytics' ),
			value: overview?.uniqueReferrers,
			comparison: comparisonOverview?.uniqueReferrers,
			href: getAdminPanelUrl( 'referrers' ),
		},
		isPanelEnabled( 'visitors' ) && {
			key: 'avgPagesPerVisit',
			label: __( 'Pages / visit', 'bimbeau-privacy-analytics' ),
			help: __(
				'Average number of page views per visit.',
				'bimbeau-privacy-analytics'
			),
			value: getPagesPerVisit( overview ),
			comparison: comparisonOverview
				? getPagesPerVisit( comparisonOverview )
				: null,
			href: getAdminPanelUrl( 'visitors' ),
			formatValue: formatRatioMetricValue,
		},
		isPanelEnabled( 'top-pages' ) && {
			key: 'avgTimePerVisit',
			label: __( 'Avg. duration', 'bimbeau-privacy-analytics' ),
			help: __(
				'Average active time spent during a visit.',
				'bimbeau-privacy-analytics'
			),
			value: overview?.avgTimePerVisitMs,
			comparison: comparisonOverview?.avgTimePerVisitMs,
			href: getAdminPanelUrl( 'top-pages' ),
			formatValue: formatClockDurationMetricValue,
		},
	].filter( Boolean );

	return (
		<KpiBand
			indicators={ indicators.map( ( indicator ) => {
				const value = Number( indicator.value ) || 0;

				return {
					key: indicator.key,
					label: indicator.label,
					help: indicator.help,
					href: indicator.href,
					value: overview
						? ( indicator.formatValue || formatCount )( value )
						: null,
					change: overview
						? getChange( value, indicator.comparison )
						: null,
				};
			} ) }
			isLoading={ isLoading }
		/>
	);
};

export default OverviewKpis;
