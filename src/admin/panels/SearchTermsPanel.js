import { useMemo } from '@wordpress/element';
import { __ } from '@wordpress/i18n';

import { formatNumber } from '../lib/formatters';
import ReportPanel from './ReportPanel';

const SearchTermsPanel = ( { rangeSelection } ) => {
	const extraFields = useMemo(
		() => [
			{
				id: 'no_result_hits',
				label: __( 'Without results', 'bimbeau-privacy-analytics' ),
				getValue: ( item ) => Number( item?.no_result_hits || 0 ),
				render: ( item ) =>
					formatNumber( Number( item?.no_result_hits || 0 ) ),
				sortable: true,
			},
		],
		[]
	);
	const filterFields = useMemo(
		() => [
			{
				id: 'results',
				label: __( 'Results', 'bimbeau-privacy-analytics' ),
				elements: [
					{
						value: '1',
						label: __(
							'Without results',
							'bimbeau-privacy-analytics'
						),
					},
				],
				param: 'without_results',
			},
		],
		[]
	);

	return (
		<ReportPanel
			title={ __( 'Search terms', 'bimbeau-privacy-analytics' ) }
			labelHeader={ __( 'Search term', 'bimbeau-privacy-analytics' ) }
			metricLabel={ __( 'Searches', 'bimbeau-privacy-analytics' ) }
			endpoint="/search-terms"
			emptyLabel={ __(
				'No search terms available.',
				'bimbeau-privacy-analytics'
			) }
			labelFallback={ __( 'Unknown', 'bimbeau-privacy-analytics' ) }
			rangeSelection={ rangeSelection }
			exportReportKey="search-terms"
			extraFields={ extraFields }
			filterFields={ filterFields }
		/>
	);
};

export default SearchTermsPanel;
