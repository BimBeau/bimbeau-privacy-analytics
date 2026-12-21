import { Button } from '@wordpress/components';
import { __, _n, sprintf } from '@wordpress/i18n';

import { getCountryFlagClass } from '../../lib/countryNames';
import { formatNumber } from '../../lib/formatters';
import FeatureIcon from '../icons/FeatureIcon';
import RollingNumber from '../RollingNumber';

/**
 * Visitors of the period in the top-left corner of the Geolocation map, with the number of
 * places, the same way the real-time map shows its active visitors. Once a country is chosen, the
 * number rolls to its visitors and the way back to the whole world comes under it.
 *
 * @param {Object}      props
 * @param {number}      props.visitors   Visitors of the period.
 * @param {string}      props.placeLabel Number of places, already formatted ("13 countries").
 * @param {Object|null} props.country    Chosen country: `{ code, label, visitors, share }`.
 * @param {Function}    props.onBack     Leaves the country.
 */
const GeoMapSummary = ( { visitors = 0, placeLabel = '', country = null, onBack } ) => (
	<div className="bbpa-geo-map-summary" aria-live="polite">
		<RollingNumber
			className="bbpa-geo-map-summary__value"
			value={ formatNumber( country ? country.visitors : visitors ) }
		/>
		{ country ? (
			<span key={ country.code } className="bbpa-geo-map-summary__country bbpa-rise">
				<span className="bbpa-geo-map-summary__name">
					<span
						className={ `bbpa-country-flag ${ getCountryFlagClass( country.code ) }` }
						aria-hidden="true"
					/>
					{ country.label }
				</span>
				<span className="bbpa-geo-map-summary__label">
					{ sprintf(
						/* translators: %s: share of total visitors. */
						__( '%s of total visitors', 'bimbeau-privacy-analytics' ),
						formatNumber( country.share, {
							style: 'percent',
							minimumFractionDigits: 1,
							maximumFractionDigits: 1,
						} )
					) }
				</span>
			</span>
		) : (
			<span className="bbpa-geo-map-summary__label bbpa-rise">
				{ _n( 'Visitor', 'Visitors', visitors, 'bimbeau-privacy-analytics' ) }
				{ placeLabel ? ` · ${ placeLabel }` : '' }
			</span>
		) }
		{ country && onBack ? (
			<Button
				className="bbpa-geo-map-summary__back bbpa-rise"
				variant="tertiary"
				onClick={ onBack }
			>
				<FeatureIcon name="chevronLeft" size={ 16 } />
				{ __( 'Whole world', 'bimbeau-privacy-analytics' ) }
			</Button>
		) : null }
	</div>
);

export default GeoMapSummary;
