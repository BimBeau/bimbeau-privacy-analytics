import { __, sprintf } from '@wordpress/i18n';
import { formatNumber } from '../../lib/formatters';

export const CMP_CHECK_ALERT_STATUSES = [
	'not_blocked',
	'never_released',
	'script_missing',
];

export const formatShare = ( value ) =>
	formatNumber( Number( value ) || 0, {
		style: 'percent',
		maximumFractionDigits: 0,
	} );

/**
 * Title and explanation of the result of the CMP check.
 *
 * @param {Object} verdict Verdict of the check.
 * @return {{title: string, text: string}} Texts.
 */
export const getVerdictCopy = ( verdict ) => {
	const status = verdict?.status || 'collecting';
	switch ( status ) {
		case 'ok':
			return {
				title: __(
					'Your CMP blocks advanced stats until consent',
					'bimbeau-privacy-analytics'
				),
				text: __(
					'The advanced stats script stays blocked until the visitor accepts statistics cookies, then starts normally. Nothing to do.',
					'bimbeau-privacy-analytics'
				),
			};
		case 'not_blocked':
			return {
				title: __(
					'Advanced stats start before visitors give consent',
					'bimbeau-privacy-analytics'
				),
				text: __(
					'No CMP controls the advanced stats script: it runs from the first page, before any choice. Detailed data is then collected without consent.',
					'bimbeau-privacy-analytics'
				),
			};
		case 'never_released':
			return {
				title: __(
					'Advanced stats never start, even when visitors accept',
					'bimbeau-privacy-analytics'
				),
				text: __(
					'Your CMP blocks the advanced stats script but never releases it after consent: no advanced data was received over the last 7 days.',
					'bimbeau-privacy-analytics'
				),
			};
		case 'script_missing':
			return {
				title: __(
					'The advanced stats script is missing from your pages',
					'bimbeau-privacy-analytics'
				),
				text:
					verdict?.source === 'probe'
						? __(
								'Advanced stats are enabled, but the script tag is nowhere in the home page HTML and no CMP was found that could be holding it. A cache or optimization plugin is removing it.',
								'bimbeau-privacy-analytics'
						  )
						: sprintf(
								/* translators: %s: share of page views, for example 61%. */
								__(
									'Advanced stats are enabled, but the script tag was missing from %s of page views. A cache, optimization or consent plugin removes it instead of holding it until consent.',
									'bimbeau-privacy-analytics'
								),
								formatShare( verdict?.absent_share )
						  ),
			};
		case 'disabled':
			return {
				title: __(
					'Save the settings to start the check',
					'bimbeau-privacy-analytics'
				),
				text: __(
					'The check starts once advanced stats are enabled and saved.',
					'bimbeau-privacy-analytics'
				),
			};
		default:
			return {
				title: __(
					'Not enough visits yet',
					'bimbeau-privacy-analytics'
				),
				text: sprintf(
					/* translators: 1: minimum number of page views, 2: page views counted so far. */
					__(
						'The check needs at least %1$s page views over the last 7 days. %2$s counted so far.',
						'bimbeau-privacy-analytics'
					),
					formatNumber( Number( verdict?.minimum_page_views ) || 0 ),
					formatNumber( Number( verdict?.page_views ) || 0 )
				),
			};
	}
};
