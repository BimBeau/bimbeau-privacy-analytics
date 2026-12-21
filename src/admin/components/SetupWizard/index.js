import { useState } from '@wordpress/element';
import { __, sprintf } from '@wordpress/i18n';
import { Button, Card, CardBody, CardFooter, Modal, Notice, Spinner } from '@wordpress/components';
import { fetchAdminJson } from '../../api/useAdminEndpoint';

const STEPS = [ 'tracking', 'geolocation', 'referrers', 'complete' ];
const CMP_DOCUMENTATION_URLS = {
	default: 'https://bimbeau-privacy-analytics.com/privacy/consent-and-cmp/',
	fr: 'https://bimbeau-privacy-analytics.com/fr/privacy/consent-and-cmp/',
};
const stepNumber = ( step ) => Math.max( 0, STEPS.indexOf( step ) ) + 1;
export const postWizard = ( action, extra = {} ) => fetchAdminJson( '/admin/setup-wizard', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify( { action, ...extra } ) } );
export const saveSettings = ( settings ) => fetchAdminJson( '/admin/settings', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify( settings ) } );
// Choices are saved in the wizard state at each step, settings only when the wizard finishes:
// a resumed wizard starts from the choices already made instead of the saved settings.
const CHOICE_SETTINGS = { advanced_stats: 'advanced_stats_enabled', referrer_favicons: 'referrer_favicons_enabled' };
const getInitialDraftSettings = ( initial ) => {
	const settings = { ...( initial?.settings || {} ) };
	const choices = initial?.state?.choices || {};
	Object.entries( CHOICE_SETTINGS ).forEach( ( [ choice, setting ] ) => {
		if ( typeof choices[ choice ] === 'boolean' ) {
			settings[ setting ] = choices[ choice ];
		}
	} );
	return settings;
};
const getCmpDocumentationUrl = () => {
	const locale = window.BBPAAdmin?.settings?.locale || window.BBPAAdmin?.locale || '';
	return String( locale ).toLowerCase().startsWith( 'fr' )
		? CMP_DOCUMENTATION_URLS.fr
		: CMP_DOCUMENTATION_URLS.default;
};

// Download the database, then read its status: an unusable file is an error, not a success.
export const downloadGeoIpDatabase = async () => {
	await fetchAdminJson( '/admin/geoip-database/update', { method: 'POST', headers: { 'Content-Type': 'application/json' } } );
	const status = await fetchAdminJson( '/admin/geoip-database/status' );
	if ( status?.database?.operational !== true ) {
		throw new Error( __( 'The GeoIP database could not be validated after download.', 'bimbeau-privacy-analytics' ) );
	}
	return status.database;
};

/**
 * What a step changes and which services it contacts. The assistant and the dashboard list show the same text.
 *
 * @param {Object} props      Component props.
 * @param {string} props.step Step name.
 */
export const SetupStepDescription = ( { step } ) => <>
	{ step === 'tracking' && <><p>{ __( 'BimBeau Privacy Analytics stores analytics data in your WordPress installation. Optional external features remain inactive until you explicitly enable them.', 'bimbeau-privacy-analytics' ) }</p><h3>{ __( 'Enable advanced statistics', 'bimbeau-privacy-analytics' ) }</h3><p>{ __( 'Advanced statistics add device details, screen resolution, active time, and other enriched information when available.', 'bimbeau-privacy-analytics' ) }</p><Notice status="info" isDismissible={ false }>{ __( 'If your website requires prior analytics consent, your CMP must block the BimBeau Privacy Analytics advanced tracker until the visitor accepts the Analytics or Statistics category. BimBeau Privacy Analytics does not replace your CMP and does not record visitor consent.', 'bimbeau-privacy-analytics' ) } <a href={ getCmpDocumentationUrl() } target="_blank" rel="noopener noreferrer">{ __( 'Read the CMP documentation.', 'bimbeau-privacy-analytics' ) }</a></Notice></> }
	{ step === 'geolocation' && <><p>{ __( 'The local GeoIP database allows BimBeau Privacy Analytics to display the geographic origin of visitors while performing IP lookups inside your WordPress installation.', 'bimbeau-privacy-analytics' ) }</p><Notice status="info" isDismissible={ false }>{ __( 'Downloading the database contacts the documented BimBeau GeoIP Database Service. The service can receive your server IP address and a technical User-Agent. Visitor IP addresses are not sent to BimBeau for local lookups.', 'bimbeau-privacy-analytics' ) }</Notice></> }
	{ step === 'referrers' && <><p>{ __( 'BimBeau Privacy Analytics can contact referrer domains to retrieve their icons and cache validated copies inside your WordPress installation.', 'bimbeau-privacy-analytics' ) }</p><Notice status="info" isDismissible={ false }>{ __( "The contacted domains can receive your server IP address and a generic technical User-Agent. No request is sent directly from the administrator's browser, and no WordPress site URL is included in the User-Agent.", 'bimbeau-privacy-analytics' ) }</Notice><p>{ __( 'This feature is visual only and can be disabled later.', 'bimbeau-privacy-analytics' ) }</p></> }
</>;

/**
 * Confirm that the site goes without geolocation.
 *
 * @param {Object}   props           Component props.
 * @param {boolean}  props.isBusy    Whether the choice is being saved.
 * @param {Function} props.onConfirm Called when the choice is confirmed.
 * @param {Function} props.onCancel  Called to return to the download.
 */
export const SkipGeolocationDialog = ( { isBusy, onConfirm, onCancel } ) => (
	<Modal title={ __( 'Continue without geolocation?', 'bimbeau-privacy-analytics' ) } onRequestClose={ onCancel } shouldReturnFocusAfterClose><p>{ __( 'Without a local GeoIP database, BimBeau Privacy Analytics will not be able to determine the geographic origin of visitors.', 'bimbeau-privacy-analytics' ) }</p><p>{ __( 'Page views, visits, and traffic sources will continue to be measured, but country, region, and city information will not be available.', 'bimbeau-privacy-analytics' ) }</p><p>{ __( 'You can download the GeoIP database later from the geolocation settings.', 'bimbeau-privacy-analytics' ) }</p><div className="bbpa-setup-wizard__dialog-actions"><Button variant="primary" isBusy={ isBusy } onClick={ onConfirm }>{ __( 'Continue without geolocation', 'bimbeau-privacy-analytics' ) }</Button><Button variant="link" onClick={ onCancel }>{ __( 'Return to the download', 'bimbeau-privacy-analytics' ) }</Button></div></Modal>
);

export const SetupWizard = ( { initial, onClose, onComplete } ) => {
	const [ payload, setPayload ] = useState( initial );
	const [ draftSettings, setDraftSettings ] = useState( () => getInitialDraftSettings( initial ) );
	const [ draftChoices, setDraftChoices ] = useState( () => ( { ...( initial?.state?.choices || {} ) } ) );
	const [ busy, setBusy ] = useState( false );
	const [ error, setError ] = useState( '' );
	const [ skipOpen, setSkipOpen ] = useState( false );
	const state = payload?.state || {};
	const step = state.current_step || 'tracking';
	const settings = draftSettings;
	const syncSavedSettings = ( result ) => {
		if ( ! result?.settings ) {
			throw new Error( __( 'Unable to save this choice. Please try again.', 'bimbeau-privacy-analytics' ) );
		}
		setPayload( ( current ) => ( { ...current, settings: result.settings } ) );
	};
	const update = async ( action, extra ) => {
		const result = await postWizard( action, extra );
		setPayload( ( current ) => ( { ...current, state: result.state } ) );
		return result;
	};
	const moveTo = ( next ) => update( 'set_step', { step: next } );
	const saveChoice = ( choice, value ) => update( 'set_choice', { choice, value } );
	const chooseTracking = async ( enabled ) => {
		setBusy( true ); setError( '' );
		try { await saveChoice( 'advanced_stats', enabled ); setDraftSettings( ( current ) => ( { ...current, advanced_stats_enabled: enabled } ) ); setDraftChoices( ( current ) => ( { ...current, advanced_stats: enabled } ) ); await moveTo( 'geolocation' ); }
		catch ( requestError ) { setError( requestError?.message || __( 'Unable to save this choice. Please try again.', 'bimbeau-privacy-analytics' ) ); }
		finally { setBusy( false ); }
	};
	const downloadGeoIp = async () => {
		setBusy( true ); setError( '' );
		try { const database = await downloadGeoIpDatabase(); await saveChoice( 'geoip_database', true ); setDraftChoices( ( current ) => ( { ...current, geoip_database: true } ) ); await update( 'mark_geoip_downloaded' ); setPayload( ( current ) => ( { ...current, geoip: { local_database_available: true }, geoipStatus: database } ) ); await moveTo( 'referrers' ); }
		catch ( requestError ) { setError( requestError?.message || __( 'Unable to download the GeoIP database. Please try again.', 'bimbeau-privacy-analytics' ) ); }
		finally { setBusy( false ); }
	};
	const skipGeoIp = async () => { setBusy( true ); try { await saveChoice( 'geoip_database', false ); setDraftChoices( ( current ) => ( { ...current, geoip_database: false } ) ); await moveTo( 'referrers' ); setSkipOpen( false ); } catch ( requestError ) { setError( requestError?.message || __( 'Unable to save this choice. Please try again.', 'bimbeau-privacy-analytics' ) ); } finally { setBusy( false ); } };
	const chooseFavicons = async ( enabled ) => { setBusy( true ); setError( '' ); try { await saveChoice( 'referrer_favicons', enabled ); setDraftSettings( ( current ) => ( { ...current, referrer_favicons_enabled: enabled } ) ); setDraftChoices( ( current ) => ( { ...current, referrer_favicons: enabled } ) ); await moveTo( 'complete' ); } catch ( requestError ) { setError( requestError?.message || __( 'Unable to save this choice. Please try again.', 'bimbeau-privacy-analytics' ) ); } finally { setBusy( false ); } };
	const finish = async () => { setBusy( true ); try { const result = await saveSettings( settings ); syncSavedSettings( result ); if ( draftChoices.referrer_favicons ) await update( 'mark_favicons_enabled' ); await update( 'complete' ); onComplete?.(); } catch ( requestError ) { setError( requestError?.message || __( 'Unable to finish configuration. Please try again.', 'bimbeau-privacy-analytics' ) ); } finally { setBusy( false ); } };
	// "Finish later" needs no saved state to be honoured: close the assistant
	// even when the request fails (it opens again on the next visit).
	const finishLater = async () => {
		let latest = payload;
		setBusy( true );
		try {
			latest = { ...payload, state: ( await update( 'start' ) ).state };
		} catch {
			// The assistant state stays unchanged on the server.
		} finally {
			setBusy( false );
		}
		onClose?.( latest );
	};
	const back = async () => {
		setBusy( true );
		setError( '' );
		try {
			await moveTo( STEPS[ Math.max( 0, stepNumber( step ) - 2 ) ] );
		} catch ( requestError ) {
			setError( requestError?.message || __( 'Unable to save this choice. Please try again.', 'bimbeau-privacy-analytics' ) );
		} finally {
			setBusy( false );
		}
	};
	const labels = { tracking: __( 'Configure analytics tracking', 'bimbeau-privacy-analytics' ), geolocation: __( 'Install the local GeoIP database', 'bimbeau-privacy-analytics' ), referrers: __( 'Display referrer favicons', 'bimbeau-privacy-analytics' ), complete: __( 'Your configuration is ready', 'bimbeau-privacy-analytics' ) };
	return <Modal className="bbpa-setup-wizard__modal" overlayClassName="bbpa-setup-wizard__overlay" title={ labels[ step ] } onRequestClose={ finishLater } shouldReturnFocusAfterClose>
		<div className="bbpa-setup-wizard">
			<p aria-live="polite">{ sprintf(
				/* translators: 1: current step number, 2: number of steps. */
				__( 'Step %1$d of %2$d', 'bimbeau-privacy-analytics' ),
				stepNumber( step ),
				STEPS.length
			) }</p>
			{ error ? <Notice status="error" isDismissible={ false }>{ error }</Notice> : null }
			<Card><CardBody>
				<SetupStepDescription step={ step } />
				{ step === 'complete' && <><p>{ __( 'Advanced statistics:', 'bimbeau-privacy-analytics' ) } { settings.advanced_stats_enabled ? __( 'Enabled', 'bimbeau-privacy-analytics' ) : __( 'Disabled', 'bimbeau-privacy-analytics' ) }</p><p>{ __( 'Local GeoIP database:', 'bimbeau-privacy-analytics' ) } { payload?.geoip?.local_database_available ? __( 'Installed', 'bimbeau-privacy-analytics' ) : __( 'Not installed', 'bimbeau-privacy-analytics' ) }</p><p>{ __( 'Automatic GeoIP updates:', 'bimbeau-privacy-analytics' ) } { settings.geoip_update_frequency === 'disabled' ? __( 'Disabled', 'bimbeau-privacy-analytics' ) : __( 'Enabled', 'bimbeau-privacy-analytics' ) }</p><p>{ __( 'Referrer favicons:', 'bimbeau-privacy-analytics' ) } { settings.referrer_favicons_enabled ? __( 'Enabled', 'bimbeau-privacy-analytics' ) : __( 'Disabled', 'bimbeau-privacy-analytics' ) }</p><p>{ __( 'Other settings use the recommended defaults and can be changed later from the BimBeau Privacy Analytics settings.', 'bimbeau-privacy-analytics' ) }</p></> }
			</CardBody><CardFooter>{ step !== 'tracking' ? <Button className="bbpa-setup-wizard__back" variant="secondary" disabled={ busy } onClick={ back }>{ __( 'Previous', 'bimbeau-privacy-analytics' ) }</Button> : null }{ step === 'tracking' ? <><Button variant="primary" isBusy={ busy } disabled={ busy } onClick={ () => chooseTracking( true ) }>{ __( 'Enable advanced statistics and continue', 'bimbeau-privacy-analytics' ) }</Button><Button variant="link" disabled={ busy } onClick={ () => chooseTracking( false ) }>{ __( 'Continue with essential statistics only', 'bimbeau-privacy-analytics' ) }</Button></> : null }{ step === 'geolocation' ? <><Button variant="primary" isBusy={ busy } disabled={ busy } onClick={ downloadGeoIp }>{ __( 'Download the GeoIP database and continue', 'bimbeau-privacy-analytics' ) }</Button><Button variant="link" disabled={ busy } onClick={ () => setSkipOpen( true ) }>{ __( 'Continue without local geolocation', 'bimbeau-privacy-analytics' ) }</Button></> : null }{ step === 'referrers' ? <><Button variant="primary" isBusy={ busy } disabled={ busy } onClick={ () => chooseFavicons( true ) }>{ __( 'Allow referrer favicons and continue', 'bimbeau-privacy-analytics' ) }</Button><Button variant="link" disabled={ busy } onClick={ () => chooseFavicons( false ) }>{ __( 'Continue without enabling favicons', 'bimbeau-privacy-analytics' ) }</Button></> : null }{ step === 'complete' ? <Button variant="primary" isBusy={ busy } disabled={ busy } onClick={ finish }>{ __( 'Finish configuration', 'bimbeau-privacy-analytics' ) }</Button> : null }</CardFooter></Card>
			<Button className="bbpa-setup-wizard__finish-later" variant="link" disabled={ busy } onClick={ finishLater }>{ busy ? <Spinner /> : null }{ __( 'Finish later', 'bimbeau-privacy-analytics' ) }</Button>
		</div>
		{ skipOpen && <SkipGeolocationDialog isBusy={ busy } onConfirm={ skipGeoIp } onCancel={ () => setSkipOpen( false ) } /> }
	</Modal>;
};

export default SetupWizard;
