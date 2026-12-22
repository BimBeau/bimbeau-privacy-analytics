import { createInterpolateElement } from '@wordpress/element';
import { __, _n, sprintf } from '@wordpress/i18n';

import PricingIcon from './PricingIcon';
import { PaymentCards } from './PricingPlans';

/**
 * Link to a page of the product site, opened next to the admin.
 *
 * @param {Object}  props          Component props.
 * @param {string}  props.href     Address.
 * @param {Element} props.children Link text.
 */
export const SiteLink = ( { href, children } ) => (
	<a href={ href } target="_blank" rel="noreferrer">
		{ children }
	</a>
);

const PricingAfterPurchase = ( { config, pricing } ) => {
	const refundDays = pricing?.refundDays || 0;
	const steps = [
		{
			title: __( 'You pay', 'bimbeau-privacy-analytics' ),
			text: __(
				'On the secure Freemius page, in your currency, with an invoice in your name.',
				'bimbeau-privacy-analytics'
			),
		},
		{
			title: __( 'You activate Pro', 'bimbeau-privacy-analytics' ),
			text: __(
				'Your settings and your statistics stay in place.',
				'bimbeau-privacy-analytics'
			),
		},
		...( refundDays > 0
			? [
					{
						title: sprintf(
							/* translators: %d: number of days of the refund guarantee. */
							_n(
								'You have %d day',
								'You have %d days',
								refundDays,
								'bimbeau-privacy-analytics'
							),
							refundDays
						),
						text: createInterpolateElement(
							__(
								'If Pro does not suit you, ask for a <a>refund</a>.',
								'bimbeau-privacy-analytics'
							),
							{ a: <SiteLink href={ config.refundPolicyUrl } /> }
						),
					},
			  ]
			: [] ),
		{
			title: __( 'You decide what comes next', 'bimbeau-privacy-analytics' ),
			text: pricing?.keepsFeatures
				? __(
						'Renew, or stop: Pro keeps working, without updates or support.',
						'bimbeau-privacy-analytics'
				  )
				: __(
						'Renew, or cancel whenever you want from your customer area.',
						'bimbeau-privacy-analytics'
				  ),
		},
	];

	return (
		<section className="bbpa-pricing-after">
			<h2>
				{ __(
					'What happens after the purchase?',
					'bimbeau-privacy-analytics'
				) }
			</h2>
			<ol className="bbpa-pricing-after__steps">
				{ steps.map( ( { title, text }, index ) => (
					<li key={ index }>
						<span
							className="bbpa-pricing-after__rank"
							aria-hidden="true"
						>
							{ index + 1 }
						</span>
						<h3>{ title }</h3>
						<p>{ text }</p>
					</li>
				) ) }
			</ol>
			<div className="bbpa-pricing-after__payment">
				<span>
					<PricingIcon name="secure" size={ 16 } />
					{ __(
						'Secure payment by Freemius',
						'bimbeau-privacy-analytics'
					) }
				</span>
				<PaymentCards src={ config.badges.cards } />
				{ config.badges.mcafee && (
					<img src={ config.badges.mcafee } alt="McAfee Secure" />
				) }
				{ config.badges.cloudflare && (
					<img src={ config.badges.cloudflare } alt="Cloudflare" />
				) }
			</div>
		</section>
	);
};

export default PricingAfterPurchase;
