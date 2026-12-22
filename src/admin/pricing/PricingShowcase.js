import { TabPanel } from '@wordpress/components';
import { __, sprintf } from '@wordpress/i18n';

import PricingIcon from './PricingIcon';
import { getPricingFeatures } from './pricingFeatures';

const DEFAULT_FEATURE = 'funnel';

const FeatureText = ( { feature } ) => (
	<span className="bbpa-pricing-showcase__feature">
		<PricingIcon name={ feature.id } />
		<span className="bbpa-pricing-showcase__text">
			<span className="bbpa-pricing-showcase__title">
				{ feature.title }
			</span>
			<span className="bbpa-pricing-showcase__description">
				{ feature.description }
			</span>
		</span>
	</span>
);

/**
 * Screens of the Pro version, one tab per feature.
 *
 * The screenshots ship with the plugin. When none is present, the same features are listed with
 * their description, so the page never shows an empty frame.
 *
 * @param {Object} props         Component props.
 * @param {Object} props.screens Screenshot addresses by feature id.
 */
const PricingShowcase = ( { screens } ) => {
	const features = getPricingFeatures().filter(
		( { description } ) => description
	);
	const illustrated = features.filter( ( { id } ) => screens[ id ] );
	const hasScreens = illustrated.length > 0;

	return (
		<section className="bbpa-pricing__section">
			<div className="bbpa-pricing__intro">
				<h2>
					{ __(
						'Look at Pro before you choose',
						'bimbeau-privacy-analytics'
					) }
				</h2>
				{ hasScreens && (
					<p>
						{ __(
							'Screens of the plugin, with a sample month of traffic.',
							'bimbeau-privacy-analytics'
						) }
					</p>
				) }
			</div>
			{ hasScreens ? (
				<TabPanel
					className="bbpa-pricing-showcase"
					orientation="vertical"
					initialTabName={
						screens[ DEFAULT_FEATURE ]
							? DEFAULT_FEATURE
							: illustrated[ 0 ].id
					}
					tabs={ illustrated.map( ( feature ) => ( {
						name: feature.id,
						title: <FeatureText feature={ feature } />,
						label: feature.title,
					} ) ) }
				>
					{ ( { name, label } ) => (
						<img
							key={ name }
							className="bbpa-pricing-showcase__screen"
							src={ screens[ name ] }
							alt={ sprintf(
								/* translators: %s: name of a feature of the Pro version. */
								__(
									'Screenshot: %s',
									'bimbeau-privacy-analytics'
								),
								label
							) }
						/>
					) }
				</TabPanel>
			) : (
				<ul className="bbpa-pricing-showcase__list">
					{ features.map( ( feature ) => (
						<li key={ feature.id }>
							<FeatureText feature={ feature } />
						</li>
					) ) }
				</ul>
			) }
		</section>
	);
};

export default PricingShowcase;
