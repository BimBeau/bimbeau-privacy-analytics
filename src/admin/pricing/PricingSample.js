import { __, _n, sprintf } from '@wordpress/i18n';

import PricingIcon from './PricingIcon';
import { formatPercent } from './pricingData';

const FUNNEL_VISITS = [ 358, 80, 13, 6 ];

/**
 * Figure of the sample data, drawn like the indicators of the reports.
 *
 * @param {Object} props       Component props.
 * @param {string} props.label Name of the figure.
 * @param {string} props.value Formatted value.
 * @param {string} props.trend Formatted change, when there is one.
 * @param {string} props.icon  Icon name.
 */
export const SampleFigure = ( { label, value, trend = '', icon } ) => (
	<div className="bbpa-pricing-sample__figure">
		<div>
			<div className="bbpa-pricing-sample__label">{ label }</div>
			<div className="bbpa-pricing-sample__value">
				{ value }
				{ trend && (
					<span className="bbpa-pricing__badge">{ trend }</span>
				) }
			</div>
		</div>
		<PricingIcon name={ icon } size={ 20 } />
	</div>
);

/**
 * Sample conversion funnel shown next to the title of the page.
 *
 * It is a drawing: assistive technologies read its description instead of its figures.
 *
 * @param {Object} props        Component props.
 * @param {string} props.locale BCP 47 language tag.
 */
const PricingSample = ( { locale } ) => {
	const number = new Intl.NumberFormat( locale );
	const steps = [
		__( 'Services page viewed', 'bimbeau-privacy-analytics' ),
		__( 'Pricing page viewed', 'bimbeau-privacy-analytics' ),
		__( '“Request a quote” click', 'bimbeau-privacy-analytics' ),
		__( 'Contact form submitted', 'bimbeau-privacy-analytics' ),
	];

	return (
		<div
			className="bbpa-pricing-sample"
			role="img"
			aria-label={ __(
				'Example of a conversion funnel in the Pro version, with the visits and drop-offs of each step.',
				'bimbeau-privacy-analytics'
			) }
		>
			<div className="bbpa-pricing-sample__figures">
				<SampleFigure
					label={ __(
						'Visits entered',
						'bimbeau-privacy-analytics'
					) }
					value={ number.format( FUNNEL_VISITS[ 0 ] ) }
					trend={ `+${ number.format( 74 ) }` }
					icon="chart"
				/>
				<SampleFigure
					label={ __(
						'Conversion rate',
						'bimbeau-privacy-analytics'
					) }
					value={ formatPercent( 1.7, locale, 1 ) }
					icon="rate"
				/>
			</div>
			<div className="bbpa-pricing-sample__funnel">
				<div className="bbpa-pricing-sample__header">
					<strong>
						{ __( 'Quote request', 'bimbeau-privacy-analytics' ) }
					</strong>
					<span>
						{ __( 'Sample data', 'bimbeau-privacy-analytics' ) }
					</span>
				</div>
				<ol className="bbpa-pricing-sample__steps">
					{ steps.map( ( name, index ) => {
						const visits = FUNNEL_VISITS[ index ];
						const share = ( visits / FUNNEL_VISITS[ 0 ] ) * 100;
						const lost = visits - FUNNEL_VISITS[ index + 1 ];

						return (
							<li key={ name }>
								<span className="bbpa-pricing-sample__rank">
									{ index + 1 }
								</span>
								<span className="bbpa-pricing-sample__name">
									{ name }
								</span>
								<span className="bbpa-pricing-sample__visits">
									<strong>{ number.format( visits ) }</strong>{ ' ' }
									({ formatPercent( share, locale, 1 ) })
								</span>
								<span className="bbpa-pricing-sample__bar">
									<span style={ { width: `${ share }%` } } />
								</span>
								{ lost > 0 && (
									<span className="bbpa-pricing-sample__lost">
										{ sprintf(
											/* translators: 1: number of visits that stopped at this step, 2: percentage of the visits of the step. */
											_n(
												'%1$s drop-off (%2$s)',
												'%1$s drop-offs (%2$s)',
												lost,
												'bimbeau-privacy-analytics'
											),
											number.format( lost ),
											formatPercent(
												( lost / visits ) * 100,
												locale,
												1
											)
										) }
									</span>
								) }
							</li>
						);
					} ) }
				</ol>
			</div>
		</div>
	);
};

export default PricingSample;
