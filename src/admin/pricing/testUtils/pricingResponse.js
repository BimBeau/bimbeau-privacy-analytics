/**
 * Answer of the Freemius pricing request, reduced to the fields the page reads.
 *
 * Test data only: the plugin never contains a price.
 */

export const createPricingRow = ( id, licenses, currency, [ monthly, annual, lifetime ] ) => ( {
	id,
	licenses,
	currency,
	monthly_price: monthly,
	annual_price: annual,
	lifetime_price: lifetime,
	is_hidden: false,
} );

export const createPricingResponse = ( { reviews = [], refundDays = 30 } = {} ) => ( {
	success: true,
	data: {
		plugin: { id: '25370', money_back_period: refundDays },
		plans: [
			{ id: '54039', name: 'free', pricing: [], is_hidden: false },
			{
				id: '54040',
				name: 'pro',
				is_hidden: false,
				is_block_features: false,
				pricing: [
					// Not sorted: the page orders the licenses itself.
					createPricingRow( '71159', null, 'eur', [ 27.99, 249, 799 ] ),
					createPricingRow( '71157', 1, 'eur', [ 7.49, 64, 229 ] ),
					createPricingRow( '71158', 5, 'eur', [ 15.99, 139, 449 ] ),
					createPricingRow( '71150', 1, 'usd', [ 7.99, 69, 249 ] ),
					createPricingRow( '71152', 5, 'usd', [ 16.99, 149, 499 ] ),
					createPricingRow( '71153', null, 'usd', [ 31.99, 279, 899 ] ),
					createPricingRow( '71154', 1, 'gbp', [ 5.99, 49, 189 ] ),
					createPricingRow( '71155', 5, 'gbp', [ 12.99, 109, 379 ] ),
					createPricingRow( '71156', null, 'gbp', [ 23.99, 209, 679 ] ),
				],
			},
		],
		reviews,
	},
} );
