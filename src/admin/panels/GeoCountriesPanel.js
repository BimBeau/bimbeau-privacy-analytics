import { useMemo } from '@wordpress/element';
import { __, sprintf } from '@wordpress/i18n';

import useKeptEndpoint from '../hooks/useKeptEndpoint';
import { normalizeAdminReportPayload } from '../api/normalizeReportPayload';
import GeoCountriesStatusNotice from '../components/GeoCountriesStatusNotice';
import CountryMap from '../components/CountryMap';
import ShareBar from '../components/ShareBar';
import ReportTableCard from '../widgets/ReportTableCard';
import { ADMIN_CONFIG } from '../constants';
import {
	getCountryFlagClass,
	getCountryLabel,
	isUnknownCountryCode,
} from '../lib/countryNames';
import { getContinentFilterField } from '../lib/continents';
import { formatNumber } from '../lib/formatters';

const COUNTRIES_FILTER_FIELDS = [ getContinentFilterField() ];

const GeoCountriesPanel = ( { range } ) => {
	const { data, isLoading, isRefreshing, error } = useKeptEndpoint(
		'/geo-countries',
		{
			...range,
			per_page: 250,
			orderby: 'visitors',
			order: 'desc',
		},
		{
			namespace: ADMIN_CONFIG?.settings?.restNamespace,
		}
	);
	const mapData = useMemo(
		() => normalizeAdminReportPayload( '/geo-countries', data ),
		[ data ]
	);
	const emptyCountryLabel = __(
		'No country data available for the selected period.',
		'bimbeau-privacy-analytics'
	);
	const unknownCountryLabel = __( 'Unknown country', 'bimbeau-privacy-analytics' );
	const configStatus = data?.configStatus || null;
	const hasHits = Number( data?.totalVisitors ?? data?.totalHits ?? 0 ) > 0;
	const totalVisitors = Number( data?.totalVisitors ?? 0 ) || 0;
	const rankingItems = useMemo(
		() =>
			( Array.isArray( mapData?.countries ) ? mapData.countries : [] ).map(
				( country ) => {
					const code = String( country?.code || country?.country_code || '' );
					return {
						id: code,
						countryCode: code,
						label: isUnknownCountryCode( code )
							? unknownCountryLabel
							: getCountryLabel( code ) || code,
						value: Number( country?.visitors ?? country?.visits ?? 0 ) || 0,
					};
				}
			),
		[ mapData, unknownCountryLabel ]
	);
	const getShare = ( item ) =>
		totalVisitors > 0
			? ( Number( item?.visitors ?? item?.visits ?? 0 ) / totalVisitors ) * 100
			: 0;
	const shareField = {
		id: 'share',
		label: __( 'Share', 'bimbeau-privacy-analytics' ),
		getValue: getShare,
		render: ( item, rows = [] ) => (
			<ShareBar value={ getShare( item ) } shares={ rows.map( getShare ) } />
		),
	};

	const renderCountryLabel = ( label, item, selectedCode, hoveredCode ) => {
		const countryCode = item?.code || item?.label || '';
		const flagClass = getCountryFlagClass( countryCode );
		const isUnknown = ! flagClass || isUnknownCountryCode( countryCode );
		const countryLabel = label || unknownCountryLabel;
		const visitors = Number( item?.visitors ?? item?.visits ?? 0 );
		const formattedVisitors = formatNumber( visitors );
		const tooltipText =
			visitors > 0
				? sprintf(
						/* translators: 1: country name, 2: visitor count. */
						__( '%1$s — %2$s visitors', 'bimbeau-privacy-analytics' ),
						countryLabel,
						formattedVisitors
				  )
				: sprintf(
						/* translators: 1: country name, 2: no data label. */
						__( '%1$s — %2$s', 'bimbeau-privacy-analytics' ),
						countryLabel,
						__( 'No data', 'bimbeau-privacy-analytics' )
				  );
		const flagLabel = isUnknown
			? __( 'Unknown country flag', 'bimbeau-privacy-analytics' )
			: sprintf(
					/* translators: %s: country name. */
					__( 'Flag of %s', 'bimbeau-privacy-analytics' ),
					countryLabel
			  );

		const content = (
			<>
				{ isUnknown ? (
					<span
						className="bbpa-country-flag bbpa-country-flag--unknown"
						role="img"
						aria-label={ flagLabel }
						title={ flagLabel }
					/>
				) : (
					<span
						className={ `bbpa-country-flag ${ flagClass }` }
						role="img"
						aria-label={ flagLabel }
						title={ flagLabel }
					/>
				) }
				<span>{ countryLabel }</span>
			</>
		);

		// The map has no place for an unknown country.
		return isUnknown ? (
			<span className="bbpa-country-label" title={ tooltipText }>
				{ content }
			</span>
		) : (
			<button
				type="button"
				className={ `bbpa-country-label bbpa-country-label--linked${
					countryCode === hoveredCode ? ' is-hovered' : ''
				}` }
				title={ tooltipText }
				data-country={ countryCode }
				aria-pressed={ countryCode === selectedCode }
			>
				{ content }
			</button>
		);
	};

	return (
		<div className="bbpa-geo-countries-panel__content">
			<GeoCountriesStatusNotice
				configStatus={ configStatus }
				hasHits={ hasHits }
			/>
			<CountryMap
				range={ range }
				data={ mapData }
				items={ rankingItems }
				totalVisitors={ totalVisitors }
				isLoading={ isLoading }
				isRefreshing={ isRefreshing }
				error={ error }
				emptyLabel={ emptyCountryLabel }
				unknownCountryLabel={ unknownCountryLabel }
				renderList={ ( selectedCode, hoveredCode ) => (
					<ReportTableCard
						withCard={ false }
						title={ __( 'Countries', 'bimbeau-privacy-analytics' ) }
						labelHeader={ __( 'Country', 'bimbeau-privacy-analytics' ) }
						range={ range }
						endpoint="/geo-countries"
						emptyLabel={ emptyCountryLabel }
						labelFallback={ unknownCountryLabel }
						formatLabel={ getCountryLabel }
						searchInBrowser
						renderLabel={ ( label, item ) =>
							renderCountryLabel( label, item, selectedCode, hoveredCode )
						}
						metricLabel={ __( 'Visitors', 'bimbeau-privacy-analytics' ) }
						metricKey="visitors"
						metricValueKey="visitors"
						metricFallbackValueKey="visits"
						metricFallbackBadgeLabel={ __( 'Legacy visits', 'bimbeau-privacy-analytics' ) }
						exportReportKey="geo-countries"
						extraFields={ [ shareField ] }
						filterFields={ COUNTRIES_FILTER_FIELDS }
					/>
				) }
			/>
		</div>
	);
};

export default GeoCountriesPanel;
