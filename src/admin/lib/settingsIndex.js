/**
 * Sections of the Settings screen and the settings that a search can find.
 *
 * Shared by the menu and the search of the Settings screen, and by the global search. The labels
 * and help texts are the strings of the screen itself, so a search finds the words that are read
 * there.
 */

import { __ } from '@wordpress/i18n';

import { ADMIN_CONFIG } from '../constants';

// Section shown when the address names none.
export const DEFAULT_SETTINGS_SECTION = 'general';

// Address of a section, and of one setting inside it.
export const SETTINGS_SECTION_QUERY_ARG = 'bbpa_settings_tab';
export const SETTING_QUERY_ARG = 'bbpa_setting';

/**
 * Sections of the Settings screen, in their order on screen.
 *
 * @return {Array<{name: string, title: string}>} Sections.
 */
export const getSettingsSections = () => [
	{
		name: 'general',
		title: __( 'General', 'bimbeau-privacy-analytics' ),
	},
	{
		name: 'tracking',
		title: __( 'Tracking & privacy', 'bimbeau-privacy-analytics' ),
	},
	{
		name: 'geolocation',
		title: __( 'Geolocation', 'bimbeau-privacy-analytics' ),
	},
	
	{
		name: 'maintenance',
		title: __( 'Maintenance', 'bimbeau-privacy-analytics' ),
	},
];

/**
 * Settings that a search can find.
 *
 * `id` is the id of the element to show. `fallbackId` is shown instead when the setting depends on
 * another one and is folded, `help` is the text read below the label, and `keywords` are other words
 * of the same block.
 *
 * @return {Array<{section: string, id: string, label: string, help?: string, keywords?: string[], fallbackId?: string}>} Settings.
 */
export const getSettingsIndex = () => [
	{
		section: 'general',
		id: 'bbpa-setting-role-access',
		label: __( 'Role access', 'bimbeau-privacy-analytics' ),
		keywords: [ __( 'Account', 'bimbeau-privacy-analytics' ) ],
	},
	
	{
		section: 'general',
		id: 'bbpa-setting-favicons',
		label: __(
			'Display referring site favicons',
			'bimbeau-privacy-analytics'
		),
		help: __(
			'When disabled, a local generic icon is displayed and no referrer domain is contacted for favicons.',
			'bimbeau-privacy-analytics'
		),
		keywords: [ __( 'Referring site icons', 'bimbeau-privacy-analytics' ) ],
	},
	{
		section: 'general',
		id: 'bbpa-setting-assistant',
		label: __( 'Configuration assistant', 'bimbeau-privacy-analytics' ),
		help: __(
			"Restart the assistant from the first step to review the plugin's main settings. Your current settings are preserved and can be changed during the different steps.",
			'bimbeau-privacy-analytics'
		),
	},
	{
		section: 'tracking',
		id: 'bbpa-setting-advanced-stats',
		label: __(
			'Enable advanced stats after consent',
			'bimbeau-privacy-analytics'
		),
		help: __(
			'Your CMP must block it until Statistics / Analytics consent is given.',
			'bimbeau-privacy-analytics'
		),
		keywords: [
			__( 'Privacy', 'bimbeau-privacy-analytics' ),
			__( 'Essential stats', 'bimbeau-privacy-analytics' ),
		],
	},
	{
		section: 'tracking',
		id: 'bbpa-setting-cmp-setup',
		fallbackId: 'bbpa-setting-advanced-stats',
		label: __( 'CMP setup', 'bimbeau-privacy-analytics' ),
		keywords: [
			__( 'Script ID:', 'bimbeau-privacy-analytics' ),
			__( 'WordPress handle:', 'bimbeau-privacy-analytics' ),
			'bbpa-advanced-tracker',
		],
	},
	{
		section: 'tracking',
		id: 'bbpa-cmp-check',
		fallbackId: 'bbpa-setting-advanced-stats',
		label: __( 'CMP check', 'bimbeau-privacy-analytics' ),
	},
	{
		section: 'tracking',
		id: 'bbpa-setting-dnt-gpc',
		label: __( 'Respect DNT / GPC', 'bimbeau-privacy-analytics' ),
		help: __(
			'Stop measurement when the visitor’s browser sends a Do Not Track or Global Privacy Control signal.',
			'bimbeau-privacy-analytics'
		),
	},
	{
		section: 'tracking',
		id: 'bbpa-setting-visitor-window',
		label: __( 'Visitor activity window', 'bimbeau-privacy-analytics' ),
		help: __(
			'Defines how long activity from the same visitor can remain grouped into one visitor row. After this period of inactivity, BimBeau Privacy Analytics starts a new visitor row. Range: 300 to 86400 seconds (5 minutes to 24 hours).',
			'bimbeau-privacy-analytics'
		),
		keywords: [ __( 'Visit measurement', 'bimbeau-privacy-analytics' ) ],
	},
	{
		section: 'tracking',
		id: 'bbpa-setting-url-cleanup',
		label: __( 'Clean URL query parameters', 'bimbeau-privacy-analytics' ),
		keywords: [ __( 'URLs & campaigns', 'bimbeau-privacy-analytics' ) ],
	},
	{
		section: 'tracking',
		id: 'bbpa-setting-url-allowlist',
		label: __( 'Allowed query parameters', 'bimbeau-privacy-analytics' ),
		help: __(
			'Comma-separated list of allowed query keys (used for URL tracking and UTM aggregation).',
			'bimbeau-privacy-analytics'
		),
		keywords: [ __( 'URLs & campaigns', 'bimbeau-privacy-analytics' ) ],
	},
	{
		section: 'tracking',
		id: 'bbpa-setting-raw-retention',
		label: __(
			'Temporary detailed events retention (days)',
			'bimbeau-privacy-analytics'
		),
		help: __(
			'Used mainly for real-time and diagnostics. Not related to Debug mode.',
			'bimbeau-privacy-analytics'
		),
		keywords: [ __( 'Data retention', 'bimbeau-privacy-analytics' ) ],
	},
	{
		section: 'tracking',
		id: 'bbpa-setting-details-retention',
		label: __( 'Report details retention', 'bimbeau-privacy-analytics' ),
		help: __(
			'Keeps detailed report dimensions such as pages, referrers, countries, devices, and visitor details.',
			'bimbeau-privacy-analytics'
		),
		keywords: [ __( 'Data retention', 'bimbeau-privacy-analytics' ) ],
	},
	{
		section: 'tracking',
		id: 'bbpa-setting-totals-retention',
		label: __( 'Long-term totals retention', 'bimbeau-privacy-analytics' ),
		help: __(
			'Keeps anonymous daily totals for dashboard KPIs and the page views/visitors chart after report details expire.',
			'bimbeau-privacy-analytics'
		),
		keywords: [ __( 'Data retention', 'bimbeau-privacy-analytics' ) ],
	},
	{
		section: 'tracking',
		id: 'bbpa-setting-cleanup-frequency',
		label: __( 'Automatic cleanup frequency', 'bimbeau-privacy-analytics' ),
		help: __(
			'Defines how often WordPress checks for expired analytics data.',
			'bimbeau-privacy-analytics'
		),
		keywords: [ __( 'Data retention', 'bimbeau-privacy-analytics' ) ],
	},
	{
		section: 'tracking',
		id: 'bbpa-setting-excluded-roles',
		label: __( 'Exclusions', 'bimbeau-privacy-analytics' ),
		help: __(
			'Select roles to exclude from tracking. Select all roles to ignore all logged-in users.',
			'bimbeau-privacy-analytics'
		),
	},
	{
		section: 'tracking',
		id: 'bbpa-setting-excluded-paths',
		label: __( 'Excluded paths', 'bimbeau-privacy-analytics' ),
		help: __(
			'Listed pages are no longer counted after you save. Statistics already recorded do not change.',
			'bimbeau-privacy-analytics'
		),
		keywords: [ __( 'Exclusions', 'bimbeau-privacy-analytics' ) ],
	},
	{
		section: 'tracking',
		id: 'bbpa-setting-debug',
		label: __( 'Debug mode', 'bimbeau-privacy-analytics' ),
		help: __(
			'Writes detailed diagnostic logs to the console and to wp-content/debug.log when WordPress debug logging is enabled.',
			'bimbeau-privacy-analytics'
		),
	},
	{
		section: 'geolocation',
		id: 'bbpa-setting-geoip-source',
		label: __( 'Geolocation source', 'bimbeau-privacy-analytics' ),
		help: __(
			'The local database works without external requests during tracking. The MaxMind API requires your credentials.',
			'bimbeau-privacy-analytics'
		),
		keywords: [ __( 'MaxMind API', 'bimbeau-privacy-analytics' ) ],
	},
	{
		section: 'geolocation',
		id: 'bbpa-setting-maxmind-account',
		fallbackId: 'bbpa-setting-geoip-source',
		label: __( 'MaxMind Account ID', 'bimbeau-privacy-analytics' ),
		help: __(
			'Numeric Account ID used for MaxMind API requests.',
			'bimbeau-privacy-analytics'
		),
	},
	{
		section: 'geolocation',
		id: 'bbpa-setting-maxmind-key',
		fallbackId: 'bbpa-setting-geoip-source',
		label: __( 'MaxMind License Key', 'bimbeau-privacy-analytics' ),
		help: __(
			'License Key used for MaxMind API requests.',
			'bimbeau-privacy-analytics'
		),
	},
	{
		section: 'geolocation',
		id: 'bbpa-setting-geoip-updates',
		fallbackId: 'bbpa-setting-geoip-source',
		label: __( 'Automatic updates', 'bimbeau-privacy-analytics' ),
		help: __(
			'GeoLite local database download frequency.',
			'bimbeau-privacy-analytics'
		),
	},
	{
		section: 'geolocation',
		id: 'bbpa-setting-geoip-manual',
		fallbackId: 'bbpa-setting-geoip-source',
		label: __( 'Manual update', 'bimbeau-privacy-analytics' ),
		help: __(
			'Immediately download the latest GeoLite database.',
			'bimbeau-privacy-analytics'
		),
	},
	{
		section: 'geolocation',
		id: 'bbpa-setting-geoip-status',
		fallbackId: 'bbpa-setting-geoip-source',
		label: __( 'GeoIP database status', 'bimbeau-privacy-analytics' ),
	},
	
	{
		section: 'maintenance',
		id: 'bbpa-setting-cleanup',
		label: __( 'Run cleanup now', 'bimbeau-privacy-analytics' ),
		help: __(
			'Run retention cleanup immediately to remove only data older than the configured retention window.',
			'bimbeau-privacy-analytics'
		),
		keywords: [ __( 'Cleanup actions', 'bimbeau-privacy-analytics' ) ],
	},
	{
		section: 'maintenance',
		id: 'bbpa-setting-uninstall',
		label: __(
			'Delete plugin tables on uninstall',
			'bimbeau-privacy-analytics'
		),
		help: __(
			'When enabled, uninstalling BimBeau Privacy Analytics drops all plugin analytics tables from the WordPress database.',
			'bimbeau-privacy-analytics'
		),
	},
	{
		section: 'maintenance',
		id: 'bbpa-setting-delete-data',
		label: __( 'Delete all analytics data', 'bimbeau-privacy-analytics' ),
		help: __(
			'Remove all aggregate KPI analytics, visitor-detail analytics, and raw log entries.',
			'bimbeau-privacy-analytics'
		),
		keywords: [ __( 'Sensitive actions', 'bimbeau-privacy-analytics' ) ],
	},
];
