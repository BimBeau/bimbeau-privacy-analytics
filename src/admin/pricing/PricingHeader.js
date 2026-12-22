import { Button } from '@wordpress/components';
import { __, sprintf } from '@wordpress/i18n';

import PricingIcon from './PricingIcon';
import PricingSample from './PricingSample';

/**
 * Text of the refund guarantee.
 *
 * @param {number} days Length of the guarantee, as set in Freemius.
 * @return {string} Text.
 */
export const getRefundLabel = ( days ) =>
	sprintf(
		/* translators: %d: number of days of the refund guarantee. */
		__( 'Refund within %d days', 'bimbeau-privacy-analytics' ),
		days
	);

const PricingHeader = ( { config, plansId, refundDays } ) => {
	const trust = [
		[
			'updates',
			__( 'Updates and support included', 'bimbeau-privacy-analytics' ),
		],
		[
			'server',
			__( 'Data stays on your server', 'bimbeau-privacy-analytics' ),
		],
		...( refundDays > 0
			? [ [ 'guarantee', getRefundLabel( refundDays ) ] ]
			: [] ),
	];

	return (
		<header className="bbpa-pricing-header">
			<div className="bbpa-pricing-header__text">
				<h1>
					{ __(
						'Turn your WordPress traffic into decisions',
						'bimbeau-privacy-analytics'
					) }
				</h1>
				<p>
					{ __(
						'See which content your visitors care about, measure the interactions that matter and share your results. Your statistics stay in WordPress.',
						'bimbeau-privacy-analytics'
					) }
				</p>
				<div className="bbpa-pricing-header__actions">
					<Button
						className="bbpa-pricing-header__button is-solid"
						href={ `#${ plansId }` }
					>
						{ __( 'See pricing', 'bimbeau-privacy-analytics' ) }
					</Button>
					<Button
						className="bbpa-pricing-header__button"
						href={ config.demoUrl }
						target="_blank"
						rel="noreferrer"
					>
						<PricingIcon name="play" size={ 16 } />
						{ __(
							'Open the Pro demo',
							'bimbeau-privacy-analytics'
						) }
					</Button>
				</div>
				<ul className="bbpa-pricing-header__trust">
					{ trust.map( ( [ icon, label ] ) => (
						<li key={ icon }>
							<PricingIcon name={ icon } size={ 16 } />
							{ label }
						</li>
					) ) }
				</ul>
			</div>
			<div className="bbpa-pricing-header__visual">
				<PricingSample locale={ config.locale } />
			</div>
		</header>
	);
};

export default PricingHeader;
