import { Button } from '@wordpress/components';
import { createInterpolateElement } from '@wordpress/element';
import { __, sprintf } from '@wordpress/i18n';

import PricingIcon from './PricingIcon';
import { SiteLink } from './PricingAfterPurchase';
import { BILLING_CYCLES, getBillingCycles } from './pricingData';

const getQuestions = ( config, pricing ) => {
	const refundDays = pricing?.refundDays || 0;
	const cycles = getBillingCycles(
		Object.values( pricing?.currencies || {} ).flat()
	);

	return [
		{
			id: 'cancel',
			question: __(
				'Can I cancel whenever I want?',
				'bimbeau-privacy-analytics'
			),
			answer: pricing?.keepsFeatures
				? __(
						'Yes, from your customer area or the Account screen. Pro keeps working afterwards, without updates or support.',
						'bimbeau-privacy-analytics'
				  )
				: __(
						'Yes, from your customer area or the Account screen.',
						'bimbeau-privacy-analytics'
				  ),
		},
		{
			id: 'statistics',
			question: __(
				'What happens to my statistics when I upgrade to Pro?',
				'bimbeau-privacy-analytics'
			),
			answer: __(
				'They stay in your WordPress database. Pro adds reports to the ones you already use.',
				'bimbeau-privacy-analytics'
			),
		},
		...( refundDays > 0
			? [
					{
						id: 'refund',
						question: __(
							'Do you offer refunds?',
							'bimbeau-privacy-analytics'
						),
						answer: createInterpolateElement(
							sprintf(
								/* translators: %d: number of days of the refund guarantee. Keep the <a> tags. */
								__(
									'Yes, for %d days. The <a>refund policy</a> explains the conditions.',
									'bimbeau-privacy-analytics'
								),
								refundDays
							),
							{ a: <SiteLink href={ config.refundPolicyUrl } /> }
						),
					},
			  ]
			: [] ),
		{
			id: 'payment',
			question: __(
				'Which payment methods do you accept?',
				'bimbeau-privacy-analytics'
			),
			answer: __(
				'Visa, Mastercard, American Express, and PayPal when your country allows it. Freemius collects the payment and issues the invoice.',
				'bimbeau-privacy-analytics'
			),
		},
		...( cycles.length === BILLING_CYCLES.length
			? [
					{
						id: 'duration',
						question: __(
							'How long does a license last?',
							'bimbeau-privacy-analytics'
						),
						answer: __(
							'One month or one year, with automatic renewal. A lifetime license is paid only once.',
							'bimbeau-privacy-analytics'
						),
					},
			  ]
			: [] ),
		{
			id: 'fees',
			question: __(
				'Are there any setup fees?',
				'bimbeau-privacy-analytics'
			),
			answer: __(
				'No, there are no setup fees on any license.',
				'bimbeau-privacy-analytics'
			),
		},
		{
			id: 'support',
			question: __(
				'Do I get updates and support?',
				'bimbeau-privacy-analytics'
			),
			answer: __(
				'Yes, as long as your license is active.',
				'bimbeau-privacy-analytics'
			),
		},
		{
			id: 'other',
			question: __(
				'I have another question before buying',
				'bimbeau-privacy-analytics'
			),
			answer: createInterpolateElement(
				__(
					'<a>Write to us</a>, we also answer questions before a purchase.',
					'bimbeau-privacy-analytics'
				),
				// eslint-disable-next-line jsx-a11y/anchor-has-content -- filled by createInterpolateElement.
				{ a: <a href={ config.contactUrl } /> }
			),
		},
	];
};

const PricingFaq = ( { config, pricing } ) => (
	<section className="bbpa-pricing__section">
		<h2>
			{ __( 'Frequently asked questions', 'bimbeau-privacy-analytics' ) }
		</h2>
		<dl className="bbpa-pricing-faq">
			{ getQuestions( config, pricing ).map(
				( { id, question, answer } ) => (
					<div key={ id }>
						<dt>{ question }</dt>
						<dd>{ answer }</dd>
					</div>
				)
			) }
		</dl>
		<div className="bbpa-pricing-contact">
			<p>
				<strong>
					{ __(
						'More sites, a custom setup or dedicated support?',
						'bimbeau-privacy-analytics'
					) }
				</strong>{ ' ' }
				{ __(
					'Write to us and we will prepare an offer for you.',
					'bimbeau-privacy-analytics'
				) }
			</p>
			<Button variant="secondary" href={ config.contactUrl }>
				<PricingIcon name="contact" size={ 16 } />
				{ __( 'Contact us', 'bimbeau-privacy-analytics' ) }
			</Button>
		</div>
	</section>
);

export default PricingFaq;
