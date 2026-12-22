/**
 * Prices of the "Upgrade to Pro" page.
 *
 * Every plan, price, currency and guarantee comes from the answer of the Freemius SDK, the same one
 * as its own pricing page. Nothing is hard-coded here: this module only normalizes that answer,
 * does the arithmetic of the page and builds the checkout address.
 */

export const BILLING_CYCLES = [ 'monthly', 'annual', 'lifetime' ];
export const DEFAULT_BILLING_CYCLE = 'annual';

const REQUEST_TIMEOUT = 20000;
const MAX_REVIEWS = 3;

const toBoolean = ( value ) =>
	value === true || value === 1 || value === '1' || value === 'true';

const toPrice = ( value ) => {
	if ( value === null || value === undefined || value === '' ) {
		return null;
	}

	const price = Number( value );
	return Number.isFinite( price ) && price > 0 ? price : null;
};

const roundPrice = ( value ) => Math.round( value * 100 ) / 100;

const toPlainText = ( value ) => {
	if ( typeof value !== 'string' || value === '' ) {
		return '';
	}

	const parsed = new window.DOMParser().parseFromString( value, 'text/html' );
	return ( parsed.body.textContent || '' ).trim();
};

const normalizeTier = ( row ) => {
	const sites = Number( row.licenses );
	const isUnlimited = row.licenses === null || row.licenses === undefined;

	if ( ! row.id || ( ! isUnlimited && ! ( sites > 0 ) ) ) {
		return null;
	}

	const prices = {
		monthly: toPrice( row.monthly_price ),
		annual: toPrice( row.annual_price ),
		lifetime: toPrice( row.lifetime_price ),
	};

	if ( ! BILLING_CYCLES.some( ( cycle ) => prices[ cycle ] !== null ) ) {
		return null;
	}

	return {
		id: String( row.id ),
		// 0 stands for an unlimited number of sites.
		sites: isUnlimited ? 0 : sites,
		currency: String( row.currency || 'usd' ).toLowerCase(),
		prices,
	};
};

const bySites = ( first, second ) =>
	( first.sites || Infinity ) - ( second.sites || Infinity );

const normalizeReviews = ( reviews ) =>
	( Array.isArray( reviews ) ? reviews : [] )
		.map( ( review ) => ( {
			id: String( review?.id || '' ),
			text: toPlainText( review?.text ),
			name: toPlainText( review?.name ),
			role: [ review?.job_title, review?.company ]
				.map( toPlainText )
				.filter( Boolean )
				.join( ', ' ),
		} ) )
		.filter( ( review ) => review.text && review.name )
		.slice( 0, MAX_REVIEWS );

/**
 * Turn the answer of Freemius into what the page displays.
 *
 * The page is designed for a single paid plan sold for several numbers of sites. It returns null
 * when Freemius describes anything else, so that the caller can hand over to the Freemius page,
 * which knows how to show it.
 *
 * @param {Object} response Answer of the Freemius pricing request.
 * @return {Object|null} Plan, tiers by currency, guarantee and reviews.
 */
export const normalizePricing = ( response ) => {
	const data = response?.data || response;
	const plans = ( Array.isArray( data?.plans ) ? data.plans : [] )
		.filter( ( plan ) => plan && ! toBoolean( plan.is_hidden ) )
		.map( ( plan ) => ( {
			plan,
			tiers: ( Array.isArray( plan.pricing ) ? plan.pricing : [] )
				.filter( ( row ) => row && ! toBoolean( row.is_hidden ) )
				.map( normalizeTier )
				.filter( Boolean ),
		} ) )
		.filter( ( { tiers } ) => tiers.length > 0 );

	if ( plans.length !== 1 ) {
		return null;
	}

	const { plan, tiers } = plans[ 0 ];
	const currencies = {};
	tiers.forEach( ( tier ) => {
		currencies[ tier.currency ] = [
			...( currencies[ tier.currency ] || [] ),
			tier,
		].sort( bySites );
	} );

	const refundDays = Number( data.plugin?.money_back_period );

	return {
		planId: String( plan.id ),
		planName: String( plan.name || '' ),
		currencies,
		refundDays: refundDays > 0 ? refundDays : 0,
		// Freemius answers false when an expired license keeps its features. An absent value is
		// not a promise, so the page then says nothing about it.
		keepsFeatures:
			( plan.is_block_features === false ||
				plan.is_block_features === 'false' ) &&
			! toBoolean( plan.is_block_features_monthly ),
		reviews: normalizeReviews( data.reviews ),
	};
};

/**
 * Billing cycles sold in a currency.
 *
 * @param {Array<Object>} tiers Tiers of the currency.
 * @return {string[]} Billing cycles, shortest first.
 */
export const getBillingCycles = ( tiers ) =>
	BILLING_CYCLES.filter( ( cycle ) =>
		tiers.some( ( tier ) => tier.prices[ cycle ] !== null )
	);

/**
 * Tier selected when the page opens: the middle one, five sites in the current offer.
 *
 * @param {Array<Object>} tiers Tiers, smallest first.
 * @return {Object|undefined} Tier.
 */
export const getDefaultTier = ( tiers ) =>
	tiers[ Math.floor( ( tiers.length - 1 ) / 2 ) ];

/**
 * Price shown for a net price.
 *
 * @param {number} net     Price without taxes, as Freemius returns it.
 * @param {number} vatRate Rate included in the displayed price (0 keeps the net price).
 * @return {number} Displayed price.
 */
export const getDisplayedPrice = ( net, vatRate = 0 ) =>
	vatRate > 0 ? roundPrice( net * ( 1 + vatRate ) ) : net;

/**
 * Part saved by paying for a year instead of twelve months.
 *
 * @param {Object} tier        Tier.
 * @param {Object} tier.prices Prices by billing cycle.
 * @return {number} Whole percentage, 0 when nothing is saved.
 */
export const getAnnualSaving = ( { prices } ) =>
	prices.monthly !== null && prices.annual !== null
		? Math.max(
				0,
				Math.floor(
					( 1 - prices.annual / ( prices.monthly * 12 ) ) * 100
				)
		  )
		: 0;

/**
 * Part saved on each site against the same number of one-site licenses.
 *
 * @param {Object}        tier  Tier.
 * @param {Array<Object>} tiers Tiers of the same currency.
 * @param {string}        cycle Billing cycle.
 * @return {number} Whole percentage, 0 when it cannot be compared.
 */
export const getSavingPerSite = ( tier, tiers, cycle ) => {
	const single = tiers.find( ( { sites } ) => sites === 1 );
	const price = tier.prices[ cycle ];

	if ( tier.sites < 2 || ! single?.prices[ cycle ] || price === null ) {
		return 0;
	}

	return Math.max(
		0,
		Math.floor(
			( 1 - price / ( single.prices[ cycle ] * tier.sites ) ) * 100
		)
	);
};

/**
 * Format a price in the language of the user.
 *
 * @param {number} value    Price.
 * @param {string} currency Currency code.
 * @param {string} locale   BCP 47 language tag.
 * @return {string} Formatted price.
 */
export const formatPrice = ( value, currency, locale ) => {
	const options = {
		style: 'currency',
		currency: currency.toUpperCase(),
		currencyDisplay: 'narrowSymbol',
		minimumFractionDigits: Number.isInteger( value ) ? 0 : 2,
		maximumFractionDigits: 2,
	};

	try {
		return new Intl.NumberFormat( locale, options ).format( value );
	} catch {
		// Older browsers do not know the narrow symbol, or the language tag.
		return `${ value } ${ options.currency }`;
	}
};

/**
 * Label of a currency in the currency menu, "EUR (€)".
 *
 * @param {string} currency Currency code.
 * @param {string} locale   BCP 47 language tag.
 * @return {string} Label.
 */
export const formatCurrencyLabel = ( currency, locale ) => {
	const code = currency.toUpperCase();

	try {
		const symbol = new Intl.NumberFormat( locale, {
			style: 'currency',
			currency: code,
			currencyDisplay: 'narrowSymbol',
		} )
			.formatToParts( 0 )
			.find( ( { type } ) => type === 'currency' )?.value;

		return symbol && symbol !== code ? `${ code } (${ symbol })` : code;
	} catch {
		return code;
	}
};

/**
 * Format a percentage in the language of the user.
 *
 * @param {number} value    Percentage (28 for 28%).
 * @param {string} locale   BCP 47 language tag.
 * @param {number} decimals Number of decimals.
 * @return {string} Formatted percentage.
 */
export const formatPercent = ( value, locale, decimals = 0 ) => {
	try {
		return new Intl.NumberFormat( locale, {
			style: 'percent',
			minimumFractionDigits: decimals,
			maximumFractionDigits: decimals,
		} )
			.format( value / 100 )
			.replace( '-', '−' );
	} catch {
		return `${ value }%`;
	}
};

/**
 * Address of the Freemius checkout for a selection.
 *
 * Same request as the Freemius pricing page: the current address keeps its arguments (language,
 * coupon) and receives those of the checkout.
 *
 * @param {Object} selection          Selection.
 * @param {string} selection.planId   Plan id.
 * @param {string} selection.planName Plan name.
 * @param {Object} selection.tier     Selected tier.
 * @param {string} selection.cycle    Billing cycle.
 * @param {string} currentUrl         Address of the page.
 * @return {string} Checkout address.
 */
export const getCheckoutUrl = (
	{ planId, planName, tier, cycle },
	currentUrl = window.location.href
) => {
	const url = new URL( currentUrl );
	url.hash = '';
	Object.entries( {
		checkout: 'true',
		plan_id: planId,
		plan_name: planName,
		billing_cycle: cycle,
		pricing_id: tier.id,
		currency: tier.currency,
	} ).forEach( ( [ name, value ] ) => url.searchParams.set( name, value ) );

	return url.toString();
};

const requestPricing = async ( requestUrl, signal ) => {
	const url = new URL( requestUrl, window.location.href );
	url.searchParams.set( 'pricing_action', 'fetch_pricing_data' );
	const response = await fetch( url.toString(), {
		credentials: 'same-origin',
		headers: { Accept: 'application/json' },
		signal,
	} );

	if ( ! response.ok ) {
		throw new Error( `HTTP ${ response.status }` );
	}

	const body = await response.json();
	if ( ! body || body.success === false ) {
		throw new Error( 'Freemius refused the request.' );
	}

	return body;
};

/**
 * Read the prices from Freemius, through the request its own pricing page uses.
 *
 * @param {string}           requestUrl Address of the request, with its nonce.
 * @param {AbortSignal|null} signal     Cancels the request when the page goes away.
 * @return {Promise<Object>} Raw answer.
 */
export const fetchPricing = ( requestUrl, signal = null ) => {
	const controller = new AbortController();
	const abort = () => controller.abort();
	const timer = setTimeout( abort, REQUEST_TIMEOUT );
	signal?.addEventListener( 'abort', abort );

	return requestPricing( requestUrl, controller.signal ).finally( () => {
		clearTimeout( timer );
		signal?.removeEventListener( 'abort', abort );
	} );
};
