/**
 * Free admin entry point for BimBeau Privacy Analytics.
 */

import { bootstrapAdmin } from './bootstrap-common';
import { mountPricingPage } from './pricing/mountPricingPage';

if ( ! mountPricingPage() ) {
	bootstrapAdmin();
}
