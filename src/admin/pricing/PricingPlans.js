import {
	Button,
	Notice,
	RadioControl,
	SelectControl,
} from '@wordpress/components';
import { useState } from '@wordpress/element';
import { __, _n, sprintf } from '@wordpress/i18n';

import PricingIcon from './PricingIcon';
import { getRefundLabel } from './PricingHeader';
import { SampleFigure } from './PricingSample';
import {
	DEFAULT_BILLING_CYCLE,
	formatCurrencyLabel,
	formatPercent,
	formatPrice,
	getAnnualSaving,
	getBillingCycles,
	getCheckoutUrl,
	getDefaultTier,
	getDisplayedPrice,
	getSavingPerSite,
} from './pricingData';
import { getPricingFeatures } from './pricingFeatures';

const getTierName = ( { sites } ) =>
	sites === 0
		? __( 'Unlimited sites', 'bimbeau-privacy-analytics' )
		: sprintf(
				/* translators: %d: number of sites of a license. */
				_n(
					'%d site',
					'%d sites',
					sites,
					'bimbeau-privacy-analytics'
				),
				sites
		  );

const getCycleTexts = () => ( {
	monthly: {
		label: __( 'Monthly', 'bimbeau-privacy-analytics' ),
		summary: __( 'monthly billing', 'bimbeau-privacy-analytics' ),
		period: __( 'per month', 'bimbeau-privacy-analytics' ),
	},
	annual: {
		label: __( 'Annual', 'bimbeau-privacy-analytics' ),
		summary: __( 'annual billing', 'bimbeau-privacy-analytics' ),
		period: __( 'per year', 'bimbeau-privacy-analytics' ),
	},
	lifetime: {
		label: __( 'Lifetime', 'bimbeau-privacy-analytics' ),
		summary: __( 'lifetime license', 'bimbeau-privacy-analytics' ),
		period: __( 'one-time payment', 'bimbeau-privacy-analytics' ),
	},
} );

/**
 * What every license contains. Hidden on phones, where the screens of the page have just shown the
 * same features.
 *
 * @param {Object} props        Component props.
 * @param {Object} props.config Page configuration.
 */
const PlanContent = ( { config } ) => (
	<div className="bbpa-pricing-plans__content">
		<div className="bbpa-pricing__intro">
			<h2>
				{ __(
					'Every Pro feature is included in every license',
					'bimbeau-privacy-analytics'
				) }
			</h2>
			<p>
				{ __(
					'You keep your statistics and everything the Free version offers. Pro adds:',
					'bimbeau-privacy-analytics'
				) }
			</p>
		</div>
		<ul className="bbpa-pricing-plans__features">
			{ getPricingFeatures().map( ( { id, title } ) => (
				<li key={ id }>
					<PricingIcon name={ id } />
					{ title }
				</li>
			) ) }
		</ul>
		<div className="bbpa-pricing-plans__sample">
			<span className="bbpa-pricing-plans__sample-title">
				{ __( 'Sample data', 'bimbeau-privacy-analytics' ) }
			</span>
			<SampleFigure
				label={ __(
					'Views of the pricing page',
					'bimbeau-privacy-analytics'
				) }
				value="598"
				trend={ `+${ formatPercent( 23.3, config.locale, 1 ) }` }
				icon="views"
			/>
			<SampleFigure
				label={ __( 'Quote requests', 'bimbeau-privacy-analytics' ) }
				value="6"
				icon="tracking"
			/>
		</div>
		<div className="bbpa-pricing-plans__demo">
			<Button
				variant="link"
				href={ config.demoUrl }
				target="_blank"
				rel="noreferrer"
			>
				<PricingIcon name="play" size={ 16 } />
				{ __( 'Open the Pro demo', 'bimbeau-privacy-analytics' ) }
			</Button>
			<p>
				{ __(
					'A complete WordPress opens in your browser. Nothing to install, no account.',
					'bimbeau-privacy-analytics'
				) }
			</p>
		</div>
	</div>
);

const PlanSelector = ( { config, pricing } ) => {
	const { locale } = config;
	const currencyCodes = Object.keys( pricing.currencies );
	const [ currency, setCurrency ] = useState(
		pricing.currencies[ config.currency ]
			? config.currency
			: currencyCodes[ 0 ]
	);
	const [ requestedCycle, setRequestedCycle ] = useState(
		config.billingCycle || DEFAULT_BILLING_CYCLE
	);
	const [ requestedSites, setRequestedSites ] = useState( null );

	// A currency can sell fewer cycles or tiers than another: the selection falls back to one that
	// exists instead of showing a price Freemius does not have.
	const currencyTiers = pricing.currencies[ currency ];
	const cycles = getBillingCycles( currencyTiers );
	const cycle =
		[ requestedCycle, DEFAULT_BILLING_CYCLE ].find( ( name ) =>
			cycles.includes( name )
		) || cycles[ 0 ];
	const tiers = currencyTiers.filter(
		( { prices } ) => prices[ cycle ] !== null
	);
	const tier =
		tiers.find( ( { sites } ) => sites === requestedSites ) ||
		getDefaultTier( tiers );

	const vatRate = currency === 'eur' ? config.vatRate : 0;
	const getPrice = ( { prices } ) =>
		formatPrice(
			getDisplayedPrice( prices[ cycle ], vatRate ),
			currency,
			locale
		);
	const cycleTexts = getCycleTexts();
	const annualSaving = Math.max( ...currencyTiers.map( getAnnualSaving ) );

	return (
		<>
			<RadioControl
				className="bbpa-pricing-plans__tiers"
				label={ __( 'Number of sites', 'bimbeau-privacy-analytics' ) }
				selected={ String( tier.sites ) }
				onChange={ ( value ) => setRequestedSites( Number( value ) ) }
				options={ tiers.map( ( option ) => {
					const saving = getSavingPerSite( option, tiers, cycle );

					return {
						value: String( option.sites ),
						label: (
							<span className="bbpa-pricing-plans__tier">
								<strong>{ getTierName( option ) }</strong>{ ' ' }
								{ saving > 0 && (
									<span className="bbpa-pricing__badge">
										{ sprintf(
											/* translators: %s: saving as a negative percentage, for example "−56%". */
											__(
												'%s per site',
												'bimbeau-privacy-analytics'
											),
											formatPercent( -saving, locale )
										) }
									</span>
								) }{ ' ' }
								<span className="bbpa-pricing-plans__tier-price">
									{ getPrice( option ) }
								</span>
							</span>
						),
					};
				} ) }
			/>

			<div className="bbpa-pricing-plans__options">
				{ cycles.length > 1 && (
					<div>
						<span
							id="bbpa-pricing-billing"
							className="bbpa-pricing-plans__label"
						>
							{ __( 'Billing', 'bimbeau-privacy-analytics' ) }
						</span>
						<div
							className="bbpa-pricing-plans__cycles"
							role="group"
							aria-labelledby="bbpa-pricing-billing"
						>
							{ cycles.map( ( name ) => (
								<Button
									key={ name }
									isPressed={ name === cycle }
									onClick={ () => setRequestedCycle( name ) }
								>
									{ cycleTexts[ name ].label }
									{ name === 'annual' && annualSaving > 0 && (
										<span className="bbpa-pricing__badge">
											{ sprintf(
												/* translators: %s: highest saving as a negative percentage, for example "−28%". */
												__(
													'up to %s',
													'bimbeau-privacy-analytics'
												),
												formatPercent(
													-annualSaving,
													locale
												)
											) }
										</span>
									) }
								</Button>
							) ) }
						</div>
					</div>
				) }
				{ currencyCodes.length > 1 && (
					<SelectControl
						className="bbpa-pricing-plans__currency"
						label={ __( 'Currency', 'bimbeau-privacy-analytics' ) }
						value={ currency }
						onChange={ setCurrency }
						options={ currencyCodes.map( ( code ) => ( {
							value: code,
							label: formatCurrencyLabel( code, locale ),
						} ) ) }
						__next40pxDefaultSize
						__nextHasNoMarginBottom
					/>
				) }
			</div>

			<div className="bbpa-pricing-plans__total" aria-live="polite">
				<div>
					<div className="bbpa-pricing-plans__summary">
						{ sprintf(
							/* translators: 1: number of sites, for example "5 sites", 2: billing, for example "annual billing". */
							__( '%1$s, %2$s', 'bimbeau-privacy-analytics' ),
							getTierName( tier ),
							cycleTexts[ cycle ].summary
						) }
					</div>
					<span className="bbpa-pricing-plans__price">
						{ getPrice( tier ) }
					</span>{ ' ' }
					<span>{ cycleTexts[ cycle ].period }</span>
				</div>
				<div className="bbpa-pricing-plans__net">
					{ vatRate > 0
						? sprintf(
								/* translators: %s: price without VAT. */
								__(
									'%s excl. VAT',
									'bimbeau-privacy-analytics'
								),
								formatPrice(
									tier.prices[ cycle ],
									currency,
									locale
								)
						  )
						: __( 'excluding taxes', 'bimbeau-privacy-analytics' ) }
				</div>
			</div>

			<Button
				className="bbpa-pricing-plans__buy"
				variant="primary"
				href={ getCheckoutUrl( { ...pricing, tier, cycle } ) }
			>
				{ __( 'Upgrade to Pro', 'bimbeau-privacy-analytics' ) }
			</Button>

			<div className="bbpa-pricing-plans__trust">
				{ pricing.refundDays > 0 && (
					<span>
						<PricingIcon name="guarantee" size={ 16 } />
						{ getRefundLabel( pricing.refundDays ) }
					</span>
				) }
				<PaymentCards src={ config.badges.cards } />
			</div>
			<p className="bbpa-pricing-plans__tax">
				{ vatRate > 0
					? sprintf(
							/* translators: %s: VAT rate, for example "20%". */
							__(
								'Prices include French VAT at %s. The exact amount depends on your country and your VAT number, and is calculated at checkout.',
								'bimbeau-privacy-analytics'
							),
							formatPercent( vatRate * 100, locale )
					  )
					: __(
							'Prices do not include taxes. VAT or the taxes of your country are calculated at checkout.',
							'bimbeau-privacy-analytics'
					  ) }
			</p>
		</>
	);
};

/**
 * Payment methods accepted by Freemius.
 *
 * @param {Object} props     Component props.
 * @param {string} props.src Image address; nothing is shown without it.
 */
export const PaymentCards = ( { src } ) =>
	src ? (
		<img
			className="bbpa-pricing__cards"
			src={ src }
			alt={ __(
				'Visa, Mastercard, American Express, JCB, iDEAL and PayPal',
				'bimbeau-privacy-analytics'
			) }
		/>
	) : null;

const PlansLoading = () => (
	<div className="bbpa-pricing-plans__loading">
		<p role="status">
			{ __(
				'Reading the prices from Freemius…',
				'bimbeau-privacy-analytics'
			) }
		</p>
		{ [ 0, 1, 2, 3, 4 ].map( ( line ) => (
			<span key={ line } className="bbpa-pricing-plans__placeholder" />
		) ) }
	</div>
);

/**
 * Message shown when the prices cannot be read. The Freemius page stays one click away, so a site
 * can always buy a license.
 *
 * @param {Object}        props             Component props.
 * @param {string}        props.freemiusUrl Address of the Freemius pricing page.
 * @param {Function|null} props.onRetry     Reads the prices again.
 */
export const PlansUnavailable = ( { freemiusUrl, onRetry = null } ) => (
	<Notice
		className="bbpa-pricing-plans__error"
		status="warning"
		isDismissible={ false }
		actions={ [
			...( onRetry
				? [
						{
							label: __(
								'Try again',
								'bimbeau-privacy-analytics'
							),
							onClick: onRetry,
							variant: 'primary',
						},
				  ]
				: [] ),
			{
				label: __(
					'Open the Freemius page',
					'bimbeau-privacy-analytics'
				),
				url: freemiusUrl,
				variant: 'secondary',
			},
		] }
	>
		<strong>
			{ __(
				'The prices could not be read from Freemius.',
				'bimbeau-privacy-analytics'
			) }
		</strong>
		<p>
			{ __(
				'Your site did not receive a usable answer. Try again, or choose your license on the Freemius page.',
				'bimbeau-privacy-analytics'
			) }
		</p>
	</Notice>
);

/**
 * Section of the prices: what a license contains, then the choice of the license.
 *
 * @param {Object}      props           Component props.
 * @param {string}      props.id        Anchor of the section.
 * @param {Object}      props.config    Page configuration.
 * @param {Object|null} props.pricing   Normalized prices.
 * @param {boolean}     props.hasFailed Whether the prices could not be read.
 * @param {Function}    props.onRetry   Reads the prices again.
 */
const PricingPlans = ( { id, config, pricing, hasFailed, onRetry } ) => {
	let selector = <PlansLoading />;
	if ( hasFailed ) {
		selector = (
			<PlansUnavailable
				freemiusUrl={ config.freemiusUrl }
				onRetry={ onRetry }
			/>
		);
	} else if ( pricing ) {
		selector = <PlanSelector config={ config } pricing={ pricing } />;
	}

	return (
		<section id={ id } className="bbpa-pricing-plans">
			<PlanContent config={ config } />
			<div className="bbpa-pricing-plans__selector">
				<h2 className="bbpa-pricing-plans__compact-title">
					{ __(
						'Upgrade to the Pro version',
						'bimbeau-privacy-analytics'
					) }
				</h2>
				{ selector }
			</div>
		</section>
	);
};

export default PricingPlans;
