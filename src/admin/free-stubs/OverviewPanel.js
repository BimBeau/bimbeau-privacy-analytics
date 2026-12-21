import { useMemo } from '@wordpress/element';
import { __ } from '@wordpress/i18n';

import useAdminEndpoint from '../api/useAdminEndpoint';
import BpaCard from '../components/BpaCard';
import HourlyHeatmap from '../components/HourlyHeatmap';
import SetupChecklist from '../components/SetupWizard/SetupChecklist';
import {
	getHourlyAvailability,
	getHourlyUnavailableReason,
	normalizeHourlyItems,
} from '../lib/hourlyHeatmap';
import { getRangeFromSelection } from '../lib/date';
import OverviewKpis from '../widgets/OverviewKpis';
import ReportTableCard from '../widgets/ReportTableCard';
import TimeseriesChart from '../widgets/TimeseriesChart';
import ReferrerLabel from '../components/ReferrerLabel';
import { isPanelEnabled } from '../constants';
import { getAdminPanelUrl } from '../lib/adminUrls';
import {
	getReferrerSourceDomain,
	getReferrerSourceFullLabel,
	getReferrerSourceKey,
} from '../lib/referrerSources';

// The referrers column is labelled Visits: ask the endpoint for the visits started from each
// referrer instead of the page views it returns by default.

const OverviewPanel = ( { rangeSelection, setRangeSelection } ) => {
	const range = useMemo(
		() => getRangeFromSelection( rangeSelection ),
		[ rangeSelection ]
	);
	const isTopPagesEnabled = isPanelEnabled( 'top-pages' );
	const isReferrersEnabled = isPanelEnabled( 'referrers' );
	const { data: hourlyData, isLoading: isHourlyLoading } =
		useAdminEndpoint( '/admin/hourly-heatmap-global', range, {
			keepPreviousData: true,
		} );
	const hourlyItems = useMemo(
		() => normalizeHourlyItems( hourlyData?.items ),
		[ hourlyData ]
	);

	return (
		<div className="bbpa-overview">
			<SetupChecklist />
			<div className="bbpa-overview__summary">
				<OverviewKpis range={ range } />
			</div>
			<div
				className={ `bbpa-overview__row bbpa-overview__row--trend${
					isReferrersEnabled ? '' : ' is-single'
				}` }
			>
				<TimeseriesChart
					range={ range }
					metric="overview"
					onRangeSelect={ setRangeSelection }
				/>
				{ isReferrersEnabled ? (
					<ReportTableCard
						title={ __( 'Top referrers', 'bimbeau-privacy-analytics' ) }
						labelHeader={ __( 'Referrer', 'bimbeau-privacy-analytics' ) }
						range={ range }
						endpoint="/referrer-sources"
						getItemLabel={ getReferrerSourceDomain }
						getComparisonKey={ getReferrerSourceKey }
						formatLabel={ getReferrerSourceFullLabel }
						columnsStorageId="overview_referrers"
						viewAllHref={ getAdminPanelUrl( 'referrers' ) }
						viewAllLabel={ __( 'See all referrers', 'bimbeau-privacy-analytics' ) }
						emptyLabel={ __( 'No referrers available.', 'bimbeau-privacy-analytics' ) }
						labelFallback={ __( 'Direct', 'bimbeau-privacy-analytics' ) }
						maxDisplayedLabelCharacters={ 50 }
						renderLabel={ ( label, item, favicon, fullLabel ) => <ReferrerLabel domain={ getReferrerSourceDomain( item ) } label={ label } fullLabel={ fullLabel } favicon={ favicon } /> }
						loadReferrerFavicons
						metricLabel={ __( 'Visits', 'bimbeau-privacy-analytics' ) }
						metricKey="visits"
						metricValueKey="visits"
						showMetricTrend
						inlineMetricChange
					/>
				) : null }
			</div>
			<div
				className={ `bbpa-overview__row bbpa-overview__row--detail${
					isTopPagesEnabled ? '' : ' is-single'
				}` }
			>
				{ isTopPagesEnabled ? (
					<ReportTableCard
						title={ __( 'Pages', 'bimbeau-privacy-analytics' ) }
						labelHeader={ __( 'Url', 'bimbeau-privacy-analytics' ) }
						range={ range }
						endpoint="/top-pages"
						columnsStorageId="overview_top-pages"
						viewAllHref={ getAdminPanelUrl( 'top-pages' ) }
						viewAllLabel={ __( 'See all pages', 'bimbeau-privacy-analytics' ) }
						emptyLabel={ __( 'No popular pages available.', 'bimbeau-privacy-analytics' ) }
						labelFallback="/"
						supportsPageLabelToggle
						showOpenButton={ false }
						showMetricTrend
						inlineMetricChange
					/>
				) : null }
				<BpaCard
					title={ __( 'Page views by day and hour', 'bimbeau-privacy-analytics' ) }
					bodyClassName={ `bbpa-refreshing${
						isHourlyLoading && hourlyData ? ' is-refreshing' : ''
					}` }
				>
					<HourlyHeatmap
						ariaLabel={ __( 'Global hourly heatmap by day and hour', 'bimbeau-privacy-analytics' ) }
						emptyDataLabel={ __( 'No global hourly data available for this period.', 'bimbeau-privacy-analytics' ) }
						unavailableLabel={ __( 'Global hourly heatmaps require hourly page aggregation data.', 'bimbeau-privacy-analytics' ) }
						items={ hourlyItems }
						hourlyAvailable={ getHourlyAvailability( hourlyData ) }
						hourlyUnavailableReason={ getHourlyUnavailableReason( hourlyData ) }
						metricLabel={ __( 'Page views', 'bimbeau-privacy-analytics' ) }
						useShortDayLabels
						withTotals
						isLoading={ isHourlyLoading && ! hourlyData }
					/>
				</BpaCard>
			</div>
		</div>
	);
};

export default OverviewPanel;
