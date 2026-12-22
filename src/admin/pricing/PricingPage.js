import { useCallback, useEffect, useState } from '@wordpress/element';
import { __ } from '@wordpress/i18n';

import PricingAfterPurchase from './PricingAfterPurchase';
import PricingFaq from './PricingFaq';
import PricingHeader from './PricingHeader';
import PricingPlans from './PricingPlans';
import PricingShowcase from './PricingShowcase';
import { fetchPricing, normalizePricing } from './pricingData';

const PLANS_ID = 'bbpa-pricing-plans';

/**
 * Prices read from Freemius when the page opens.
 *
 * @param {Object}   config     Page configuration.
 * @param {Function} onHandOver Called when Freemius describes an offer this page cannot show.
 * @return {Object} Prices, failure and function that reads them again.
 */
const usePricing = ( config, onHandOver ) => {
	const [ attempt, setAttempt ] = useState( 0 );
	const [ state, setState ] = useState( { pricing: null, hasFailed: false } );

	useEffect( () => {
		const controller = new AbortController();
		setState( { pricing: null, hasFailed: false } );

		fetchPricing( config.requestUrl, controller.signal )
			.then( ( response ) => {
				if ( controller.signal.aborted ) {
					return;
				}

				const pricing = normalizePricing( response );
				if ( pricing ) {
					setState( { pricing, hasFailed: false } );
				} else if ( ( response?.data || response )?.plans?.length ) {
					onHandOver( config.freemiusUrl );
				} else {
					setState( { pricing: null, hasFailed: true } );
				}
			} )
			.catch( () => {
				if ( ! controller.signal.aborted ) {
					setState( { pricing: null, hasFailed: true } );
				}
			} );

		return () => controller.abort();
	}, [ attempt, config, onHandOver ] );

	const retry = useCallback(
		() => setAttempt( ( previous ) => previous + 1 ),
		[]
	);

	return { ...state, retry };
};

const openPage = ( url ) => window.location.replace( url );

const Reviews = ( { reviews } ) => (
	<section className="bbpa-pricing__section">
		<h2>{ __( 'What customers say', 'bimbeau-privacy-analytics' ) }</h2>
		<div className="bbpa-pricing-reviews">
			{ reviews.map( ( { id, text, name, role } ) => (
				<figure key={ id || name }>
					<blockquote>{ text }</blockquote>
					<figcaption>
						{ [ name, role ].filter( Boolean ).join( ', ' ) }
					</figcaption>
				</figure>
			) ) }
		</div>
	</section>
);

/**
 * "Upgrade to Pro" page of the Free version.
 *
 * @param {Object}   props            Component props.
 * @param {Object}   props.config     Configuration printed by PHP (window.BBPAPricing).
 * @param {Function} props.onHandOver Opens the Freemius page; replaced in tests.
 */
const PricingPage = ( { config, onHandOver = openPage } ) => {
	const { pricing, hasFailed, retry } = usePricing( config, onHandOver );

	return (
		<div className="bbpa-pricing">
			<PricingHeader
				config={ config }
				plansId={ PLANS_ID }
				refundDays={ pricing?.refundDays || 0 }
			/>
			<PricingShowcase screens={ config.screens } />
			<PricingPlans
				id={ PLANS_ID }
				config={ config }
				pricing={ pricing }
				hasFailed={ hasFailed }
				onRetry={ retry }
			/>
			<PricingAfterPurchase config={ config } pricing={ pricing } />
			{ pricing?.reviews.length > 0 && (
				<Reviews reviews={ pricing.reviews } />
			) }
			<PricingFaq config={ config } pricing={ pricing } />
		</div>
	);
};

export default PricingPage;
