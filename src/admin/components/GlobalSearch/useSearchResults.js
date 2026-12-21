import { useMemo } from '@wordpress/element';
import { __, _n, sprintf } from '@wordpress/i18n';

import useAdminEndpoint from '../../api/useAdminEndpoint';
import { ADMIN_CONFIG } from '../../constants';
import * as adminUrls from '../../lib/adminUrls';
import { getCountryLabel, isUnknownCountryCode } from '../../lib/countryNames';
import { decodeHtmlEntities, formatNumber } from '../../lib/formatters';
import { LIST_SEARCH_PARAM } from '../../lib/listSearch';
import {
	getSettingsIndex,
	getSettingsSections,
	SETTING_QUERY_ARG,
	SETTINGS_SECTION_QUERY_ARG,
} from '../../lib/settingsIndex';
import { foldText } from '../../lib/textMatch';
import { searchSettings } from '../SettingsScreen/search';

const ROWS_PER_GROUP = 4;
const ROWS_WITHOUT_QUERY = 3;

// Arguments of the screen being left that would change the one being opened.
const CLEARED_ARGS = {
	bbpa_tab: null,
	bbpa_country: null,
	[ SETTINGS_SECTION_QUERY_ARG ]: null,
	[ SETTING_QUERY_ARG ]: null,
	[ LIST_SEARCH_PARAM ]: null,
	
};

const getPanelUrl = ( panel, params = {} ) =>
	adminUrls.getAdminPanelUrl( panel, { ...CLEARED_ARGS, ...params } );

const getPageUrl = ( path ) => {
	
	return getPanelUrl( 'top-pages', { [ LIST_SEARCH_PARAM ]: path } );
};

const getPageViews = ( count ) =>
	sprintf(
		/* translators: %s: page views count. */
		_n( '%s page view', '%s page views', count, 'bimbeau-privacy-analytics' ),
		formatNumber( count )
	);

const getVisits = ( count ) =>
	sprintf(
		/* translators: %s: number of visits. */
		_n( '%s visit', '%s visits', count, 'bimbeau-privacy-analytics' ),
		formatNumber( count )
	);

const getVisitors = ( count ) =>
	sprintf(
		/* translators: %s: number of visitors. */
		_n( '%s visitor', '%s visitors', count, 'bimbeau-privacy-analytics' ),
		formatNumber( count )
	);

/**
 * One result per site: a site has one row per channel its visits came through.
 *
 * @param {Object[]} items /referrer-sources rows.
 * @return {Object[]} `{ domain, visits }`, in the order of the report.
 */
const groupByDomain = ( items ) => {
	const visitsByDomain = new Map();
	items.forEach( ( item ) => {
		// Direct visits have no site to open.
		if ( item?.referrer_domain ) {
			visitsByDomain.set(
				item.referrer_domain,
				( visitsByDomain.get( item.referrer_domain ) || 0 ) +
					( Number( item.visits ) || 0 )
			);
		}
	} );

	return Array.from( visitsByDomain, ( [ domain, visits ] ) => ( {
		domain,
		visits,
	} ) );
};

// A few letters are in every explanation: only the names count until the search says more.
const MIN_LENGTH_FOR_HELP = 4;

/**
 * Settings found by their name, then by their explanation.
 *
 * @param {string} query Search as typed.
 * @return {Object[]} Results, with their section as detail.
 */
const getSettingResults = ( query ) =>
	searchSettings( query, getSettingsIndex(), getSettingsSections() )
		.filter(
			( setting ) =>
				setting.rank === 0 ||
				query.trim().length >= MIN_LENGTH_FOR_HELP
		)
		.slice( 0, ROWS_PER_GROUP )
		.map( ( setting ) => ( {
			id: `setting-${ setting.id }`,
			label: setting.label,
			detail: setting.sectionTitle,
			href: getPanelUrl( 'settings', {
				[ SETTINGS_SECTION_QUERY_ARG ]: setting.section,
				[ SETTING_QUERY_ARG ]: setting.id,
			} ),
		} ) );

/**
 * What the global search finds, by kind.
 *
 * Lists come from the reports of the selected period, so a result shows the same figure as its
 * report. Screens are found at once; the previous results stay while the next ones load.
 *
 * @param {Object}   options        Options.
 * @param {string}   options.query  Search as typed.
 * @param {string}   options.asked  Search sent to the server (the same, once typing pauses).
 * @param {Object[]} options.panels Screens the visitor can open.
 * @param {Object}   options.range  Date range.
 * @return {{groups: Object[], isLoading: boolean}} Groups ({ id, title, items, isWaiting }).
 */
const useSearchResults = ( { query, asked, panels, range } ) => {
	const canOpen = ( name ) => panels.some( ( panel ) => panel.name === name );
	const options = {
		namespace: ADMIN_CONFIG?.settings?.restNamespace,
		keepPreviousData: true,
	};
	const listParams = {
		start: range.start,
		end: range.end,
		page: 1,
		per_page: asked ? ROWS_PER_GROUP : ROWS_WITHOUT_QUERY,
		search: asked,
	};

	const pages = useAdminEndpoint(
		'/top-pages',
		{ ...listParams, include_avg_time: false },
		{ ...options, enabled: canOpen( 'top-pages' ) }
	);
	const referrers = useAdminEndpoint(
		'/referrer-sources',
		{ ...listParams, per_page: 20, orderby: 'visits', order: 'desc' },
		{ ...options, enabled: canOpen( 'referrers' ) }
	);
	// Country names are known by the browser only: the whole list is asked for once.
	const countries = useAdminEndpoint(
		'/geo-countries',
		{
			start: range.start,
			end: range.end,
			per_page: 250,
			orderby: 'visitors',
			order: 'desc',
		},
		{ ...options, enabled: canOpen( 'geolocation' ) }
	);
	const terms = useAdminEndpoint( '/search-terms', listParams, {
		...options,
		enabled: Boolean( asked ) && canOpen( 'search-terms' ),
	} );
	let cities = null;
	

	const groups = useMemo( () => {
		const needle = foldText( query ).trim();
		const matches = ( label ) => foldText( label ).includes( needle );

		const reports = {
			id: 'reports',
			title: __( 'Reports', 'bimbeau-privacy-analytics' ),
			icon: 'visits',
			items: panels
				.filter( ( panel ) => matches( panel.title ) )
				.map( ( panel ) => ( {
					id: `report-${ panel.name }`,
					label: panel.title,
					href: getPanelUrl( panel.name ),
				} ) ),
		};
		const found = [
			{
				id: 'pages',
				title: __( 'Pages', 'bimbeau-privacy-analytics' ),
				icon: 'page',
				isWaiting: pages.isLoading && ! pages.data,
				items: ( pages.data?.items || [] ).map( ( item ) => {
					const path = String( item?.label || '' );
					const title = decodeHtmlEntities( item?.page_title || '' );

					return {
						id: `page-${ path }`,
						label: title || path,
						detail: title ? path : '',
						value: getPageViews( Number( item?.hits ) || 0 ),
						href: getPageUrl( path ),
					};
				} ),
			},
			{
				id: 'referrers',
				title: __( 'Referring sites', 'bimbeau-privacy-analytics' ),
				icon: 'site',
				isWaiting: referrers.isLoading && ! referrers.data,
				items: groupByDomain( referrers.data?.items || [] )
					.slice( 0, needle ? ROWS_PER_GROUP : ROWS_WITHOUT_QUERY )
					.map( ( { domain, visits } ) => ( {
						id: `referrer-${ domain }`,
						label: domain,
						value: getVisits( visits ),
						href: getPanelUrl( 'referrers', {
							[ LIST_SEARCH_PARAM ]: domain,
						} ),
					} ) ),
			},
			{
				id: 'countries',
				title: __( 'Countries', 'bimbeau-privacy-analytics' ),
				icon: 'place',
				items: needle
					? ( countries.data?.countries || [] )
							.filter(
								( item ) => ! isUnknownCountryCode( item?.code )
							)
							.map( ( item ) => ( {
								id: `country-${ item.code }`,
								label: getCountryLabel( item.code ) || item.code,
								value: getVisitors(
									Number( item.visitors ) || 0
								),
								href: getPanelUrl( 'geolocation', {
									bbpa_country: item.code,
								} ),
							} ) )
							.filter( ( item ) => matches( item.label ) )
							.slice( 0, ROWS_PER_GROUP )
					: [],
			},
			
			{
				id: 'terms',
				title: __( 'Search terms', 'bimbeau-privacy-analytics' ),
				icon: 'search',
				items: ( ( needle && terms.data?.items ) || [] ).map(
					( item ) => ( {
						id: `term-${ item.label }`,
						label: decodeHtmlEntities( item.label || '' ),
						value: formatNumber( Number( item.hits ) || 0 ),
						href: getPanelUrl( 'search-terms', {
							[ LIST_SEARCH_PARAM ]: item.label,
						} ),
					} )
				),
			},
			{
				id: 'settings',
				title: __( 'Settings', 'bimbeau-privacy-analytics' ),
				icon: 'settings',
				items:
					needle && panels.some( ( panel ) => panel.name === 'settings' )
						? getSettingResults( query )
						: [],
			},
		];

		// Typing the name of a screen is the fastest way to it; before that, the figures come first.
		return ( needle ? [ reports, ...found ] : [ ...found, reports ] ).filter(
			( group ) => group.items.length > 0 || group.isWaiting
		);
	}, [
		cities?.data,
		countries.data,
		pages.data,
		pages.isLoading,
		panels,
		query,
		referrers.data,
		referrers.isLoading,
		terms.data,
	] );

	return {
		groups,
		isLoading:
			query.trim() !== asked ||
			[ pages, referrers, countries, cities, terms ].some(
				( request ) => request?.isLoading
			),
	};
};

export default useSearchResults;
