import { Component, createRoot } from '@wordpress/element';

import PricingPage from './PricingPage';
import { PlansUnavailable } from './PricingPlans';

/**
 * Configuration of the page, with safe defaults for every optional value.
 *
 * @return {Object|null} Configuration, or null when PHP did not print one.
 */
const getPricingConfig = () => {
	const config = window.BBPAPricing;

	if ( ! config?.requestUrl || ! config?.freemiusUrl ) {
		return null;
	}

	return {
		...config,
		locale: config.locale || 'en-US',
		currency: String( config.currency || '' ).toLowerCase(),
		vatRate: Number( config.vatRate ) || 0,
		// PHP encodes an empty list of images as an array.
		screens: config.screens || {},
		badges: config.badges || {},
	};
};

/** Keeps the Freemius page reachable if this one cannot be drawn. */
class PricingBoundary extends Component {
	state = { hasError: false };

	static getDerivedStateFromError() {
		return { hasError: true };
	}

	render() {
		return this.state.hasError ? (
			<div className="bbpa-pricing">
				<PlansUnavailable freemiusUrl={ this.props.freemiusUrl } />
			</div>
		) : (
			this.props.children
		);
	}
}

/**
 * Draw the "Upgrade to Pro" page when the current screen contains its root element.
 *
 * @return {boolean} Whether the page was mounted.
 */
export const mountPricingPage = () => {
	const config = getPricingConfig();
	const root = config && document.getElementById( config.rootId );

	if ( ! root ) {
		return false;
	}

	createRoot( root ).render(
		<PricingBoundary freemiusUrl={ config.freemiusUrl }>
			<PricingPage config={ config } />
		</PricingBoundary>
	);

	return true;
};
