import { __ } from '@wordpress/i18n';

/**
 * What the Pro version adds, in the order of the page.
 *
 * The id is also the name of the screenshot (assets/images/pricing/{fr,en}/{id}.webp). A feature
 * without a description is only listed next to the licenses.
 *
 * @return {Array<Object>} Features.
 */
export const getPricingFeatures = () => [
	{
		id: 'tracking',
		title: __( 'Event tracking', 'bimbeau-privacy-analytics' ),
		description: __(
			'Follow clicks on your buttons, form submissions and visits to your key pages.',
			'bimbeau-privacy-analytics'
		),
	},
	{
		id: 'funnel',
		title: __( 'Conversion funnels', 'bimbeau-privacy-analytics' ),
		description: __(
			'Measure, step by step, the path that leads to a quote request or a purchase.',
			'bimbeau-privacy-analytics'
		),
	},
	{
		id: 'page',
		title: __( 'Details of each page', 'bimbeau-privacy-analytics' ),
		description: __(
			'Trend, referring sites, visitors, devices, cities and engagement, page by page.',
			'bimbeau-privacy-analytics'
		),
	},
	{
		id: 'store',
		title: __( 'WooCommerce revenue', 'bimbeau-privacy-analytics' ),
		description: __(
			'Orders, revenue and conversion rate for each acquisition channel.',
			'bimbeau-privacy-analytics'
		),
	},
	{
		id: 'cities',
		title: __( 'Cities on the map', 'bimbeau-privacy-analytics' ),
		description: __(
			'The list of cities and their markers on the map, on top of the countries.',
			'bimbeau-privacy-analytics'
		),
	},
	{
		id: 'export',
		title: __( 'CSV, JSON and Excel exports', 'bimbeau-privacy-analytics' ),
		description: __(
			'Export filtered reports for your clients, your archives or your spreadsheets.',
			'bimbeau-privacy-analytics'
		),
	},
	{
		id: 'app',
		title: __( 'Statistics app', 'bimbeau-privacy-analytics' ),
		description: __(
			'A dedicated interface, on desktop or mobile, outside the WordPress admin.',
			'bimbeau-privacy-analytics'
		),
	},
	{
		id: 'editor',
		title: __( 'Statistics in the editor', 'bimbeau-privacy-analytics' ),
		description: __(
			'Small charts in your content lists and a summary while you edit.',
			'bimbeau-privacy-analytics'
		),
	},
	{
		id: 'email',
		title: __( 'Email summaries', 'bimbeau-privacy-analytics' ),
		description: __(
			'Key metrics, pages and channels, every day, week or month.',
			'bimbeau-privacy-analytics'
		),
	},
	{
		id: 'menu',
		title: __( 'Choice of displayed reports', 'bimbeau-privacy-analytics' ),
	},
];
