/**
 * Admin application shell for BimBeau Privacy Analytics.
 */

import { useCallback, useEffect, useMemo, useRef, useState } from '@wordpress/element';
import { Button } from '@wordpress/components';
import Notice from './components/BrandNotice';
import CmpCheckNotice from './components/CmpCheckNotice';
import { __, _n, sprintf } from '@wordpress/i18n';

import { ADMIN_CONFIG, isPanelEnabled } from './constants';
import {
	fetchAdminJson,
	reloadForAuthRequired,
	useAuthRequiredState,
} from './api/useAdminEndpoint';
import { fetchGeoIpDatabaseStatus } from './api/geoipDatabaseStatus';
import useRealtimeSnapshot from './hooks/useRealtimeSnapshot';
import useSharedRangeSelection from './hooks/useSharedRangePreset';
import { isAdvancedStatsEnabled } from './lib/adminConstants';
import { getAdminPanelUrl } from './lib/adminUrls';
import { formatNumber } from './lib/formatters';
import { isAdminDebugEnabled } from './lib/runtimeConfig';
import {
	createLogger,
	createTraceId,
	getRuntimeDiagnostics,
	setupGlobalErrorHandlers,
} from './logger';
import {
	getCurrentPanelTitle,
	getPanelComponent,
	getVisiblePanels,
	normalizePanels,
} from './panels/registry';
import FeatureIcon from './components/icons/FeatureIcon';
import PeriodFilter from './widgets/PeriodFilter';
import SetupWizard from './components/SetupWizard';
import {
	consumeSetupWizardCompletedFlash,
	persistSetupWizardCompletedFlash,
	reloadAdminPage,
} from './lib/adminReload';

const HEADING_NOTICE_SELECTOR = [
	'.bbpa-admin-app__heading > .notice',
	'.bbpa-admin-app__heading > .fs-notice',
].join( ', ' );

// Screens that do not read the selected period: Settings, and Real-time, which always shows
// the current activity.
const PANELS_WITHOUT_PERIOD = [ 'settings', 'realtime' ];

const AdminAppCore = ( { appContext = 'admin', hasPremiumAccess = false, HeaderBrand = null, Navigation = null, extensionNotices = null } ) => {
	const debugEnabled = isAdminDebugEnabled( ADMIN_CONFIG );
	const logger = useMemo(
		() => createLogger( { debugEnabled } ),
		[ debugEnabled ]
	);

	const panels = normalizePanels( ADMIN_CONFIG?.panels );
	const visiblePanels = getVisiblePanels( panels, hasPremiumAccess, appContext );
	const firstVisiblePanel = visiblePanels[ 0 ]?.name || 'dashboard';
	const requestedPanel = ADMIN_CONFIG?.currentPanel || firstVisiblePanel;
	const hasRequestedPanel = visiblePanels.some(
		( panel ) => panel.name === requestedPanel
	);
	const currentPanel = hasRequestedPanel ? requestedPanel : firstVisiblePanel;
	const currentPanelConfig =
		visiblePanels.find( ( panel ) => panel.name === currentPanel ) || null;
	const PanelComponent = getPanelComponent( currentPanel );
	const panelTitle = getCurrentPanelTitle( currentPanel, visiblePanels );
	const pluginLabel =
		ADMIN_CONFIG?.settings?.pluginLabel ||
		__( 'Statistics', 'bimbeau-privacy-analytics' );
	const pluginVersion = ADMIN_CONFIG?.settings?.pluginVersion || '';
	const pluginVersionLabel = pluginVersion ? `v${ pluginVersion }` : '';
	const dashboardUrl = useMemo( () => getAdminPanelUrl( 'dashboard' ), [] );
	const [ rangeSelection, setRangeSelection ] = useSharedRangeSelection();
	const noticesContainerRef = useRef( null );
	const headingRef = useRef( null );
	const [ hasFreemiusNotices, setHasFreemiusNotices ] = useState( false );
	const [ geoIpDatabaseStatus, setGeoIpDatabaseStatus ] = useState( null );
	const [ geoIpStatusError, setGeoIpStatusError ] = useState( null );
	const [ setupWizard, setSetupWizard ] = useState( null );
	const [ isSetupWizardLoaded, setIsSetupWizardLoaded ] = useState( false );
	const [ isSetupWizardOpen, setIsSetupWizardOpen ] = useState( false );
	const [ setupNotice, setSetupNotice ] = useState( false );
	const [ isSetupWizardRestarting, setIsSetupWizardRestarting ] = useState( false );
	const [ isSetupWizardResuming, setIsSetupWizardResuming ] = useState( false );
	const setupWizardRequestRef = useRef( null );
	const setupWizardResetRef = useRef( null );
	const isSetupWizardMountedRef = useRef( true );
	const [ isGeoIpStatusLoading, setIsGeoIpStatusLoading ] = useState( true );
	const { isAuthRequired, error: authRequiredError } = useAuthRequiredState();
	const isRealtimeEnabled =
		isAdvancedStatsEnabled( ADMIN_CONFIG?.settings ) &&
		isPanelEnabled( 'realtime' );
	// The header counter is only polled while its real-time button is shown.
	const { data: realtimeData, isLoading: isRealtimeLoading } =
		useRealtimeSnapshot( {
			enabled: ! isAuthRequired && isRealtimeEnabled,
			currentPanel,
		} );
	const activeRealtimeVisitors = Number( realtimeData?.activeVisitors ?? 0 );
	const realtimeUrl = useMemo( () => getAdminPanelUrl( 'realtime' ), [] );
	const formattedRealtimeVisitors = formatNumber( activeRealtimeVisitors );
	const realtimeLabel =
		isRealtimeLoading && ! realtimeData
			? __( 'Visitors', 'bimbeau-privacy-analytics' )
			: sprintf(
					/* translators: %s: active real-time visitor count. */
					_n(
						'%s Visitor',
						'%s Visitors',
						activeRealtimeVisitors,
						'bimbeau-privacy-analytics'
					),
					formattedRealtimeVisitors
			  );
	const isRealtimeSkeletonVisible = isRealtimeLoading && ! realtimeData;
	// Phones show only the count, so the button carries the full sentence for screen readers.
	const realtimeAccessibleLabel = isRealtimeSkeletonVisible
		? __( 'Real-time visitors', 'bimbeau-privacy-analytics' )
		: sprintf(
				/* translators: %s: active real-time visitor count. */
				_n(
					'%s visitor right now',
					'%s visitors right now',
					activeRealtimeVisitors,
					'bimbeau-privacy-analytics'
				),
				formattedRealtimeVisitors
		  );
	// The header names the screen being viewed (Dashboard, Pages…), not the plugin.
	const headerTitle = currentPanelConfig?.title || pluginLabel;
	const lookupMode =
		ADMIN_CONFIG?.settings?.geoipLookupMode || 'local_database';
	const geolocationSettingsUrl = useMemo(
		() =>
			getAdminPanelUrl( 'settings', {
				bbpa_settings_tab: 'geolocation',
			} ),
		[]
	);
	const shouldShowMissingGeoIpDatabaseNotice =
		isSetupWizardLoaded &&
		setupWizard?.state?.status === 'completed' &&
		lookupMode === 'local_database' &&
		! isAuthRequired &&
		! geoIpStatusError &&
		! isGeoIpStatusLoading &&
		geoIpDatabaseStatus !== null &&
		Object.prototype.hasOwnProperty.call( geoIpDatabaseStatus, 'local_available' ) &&
		Object.prototype.hasOwnProperty.call( geoIpDatabaseStatus, 'operational' ) &&
		Object.prototype.hasOwnProperty.call( geoIpDatabaseStatus, 'last_success_at' ) &&
		Number( geoIpDatabaseStatus?.last_success_at || 0 ) <= 0 &&
		geoIpDatabaseStatus?.local_available !== true &&
		geoIpDatabaseStatus?.operational !== true;

	useEffect( () => {
		if ( consumeSetupWizardCompletedFlash() ) {
			setSetupNotice( { status: 'success', message: __( 'Initial configuration completed.', 'bimbeau-privacy-analytics' ) } );
		}
	}, [] );

	useEffect( () => {
		if ( isAuthRequired ) {
			setIsGeoIpStatusLoading( false );
			return undefined;
		}

		let isCurrent = true;
		setIsGeoIpStatusLoading( true );
		setGeoIpStatusError( null );

		fetchGeoIpDatabaseStatus()
			.then( ( payload ) => {
				if ( isCurrent ) {
					setGeoIpDatabaseStatus( payload?.database || null );
				}
			} )
			.catch( ( requestError ) => {
				if ( isCurrent ) {
					setGeoIpDatabaseStatus( null );
					setGeoIpStatusError( requestError || { code: 'request_error' } );
				}
			} )
			.finally( () => {
				if ( isCurrent ) {
					setIsGeoIpStatusLoading( false );
				}
			} );

		return () => {
			isCurrent = false;
		};
	}, [ isAuthRequired ] );

	useEffect( () => {
		isSetupWizardMountedRef.current = true;
		return () => {
			isSetupWizardMountedRef.current = false;
		};
	}, [] );

	const restartSetupWizard = useCallback( async () => {
			if ( setupWizardResetRef.current ) {
				return setupWizardResetRef.current;
			}

			try {
				setSetupNotice( false );
				setIsSetupWizardRestarting( true );
				const resetRequest = fetchAdminJson( '/admin/setup-wizard', {
					method: 'POST',
					headers: { 'Content-Type': 'application/json' },
					body: JSON.stringify( { action: 'reset' } ),
				} );
				setupWizardResetRef.current = resetRequest;
				const result = await resetRequest;
				const refreshed = await fetchAdminJson( '/admin/setup-wizard' );
				if ( ! isSetupWizardMountedRef.current ) {
					return;
				}
				setSetupWizard( {
					...refreshed,
					state: result?.state || refreshed?.state,
				} );
				setIsSetupWizardOpen( true );
			} catch ( error ) {
				if ( isSetupWizardMountedRef.current ) {
					setSetupNotice( {
						status: 'error',
						message: __(
							'Unable to restart the configuration assistant. Please try again.',
							'bimbeau-privacy-analytics'
						),
					} );
				}
				logger.warn( 'Unable to reset setup wizard', {
					action: 'admin.setup_wizard_reset_failed',
					message: error?.message || String( error ),
				} );
			} finally {
				setupWizardResetRef.current = null;
				if ( isSetupWizardMountedRef.current ) {
					setIsSetupWizardRestarting( false );
				}
			}
	}, [ logger ] );

	useEffect( () => {
		if ( isAuthRequired ) {
			setupWizardRequestRef.current = null;
			setSetupWizard( null );
			setIsSetupWizardLoaded( true );
			return undefined;
		}
		let current = true;
		setIsSetupWizardLoaded( false );
		if ( ! setupWizardRequestRef.current ) {
			setupWizardRequestRef.current = fetchAdminJson( '/admin/setup-wizard' ).then( async ( payload ) => {
				if ( ! payload?.auto_open_allowed ) {
					return payload;
				}
				const opened = await fetchAdminJson( '/admin/setup-wizard', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify( { action: 'mark_auto_opened' } ) } );
				return { ...payload, state: opened?.state || payload.state, auto_open_allowed: false, shouldOpen: true };
			} );
		}
		setupWizardRequestRef.current.then( ( payload ) => {
			if ( ! current ) return;
			setSetupWizard( payload );
			if ( payload?.shouldOpen ) {
				setIsSetupWizardOpen( true );
			}
		} ).catch( () => {
			if ( current ) setSetupWizard( null );
		} ).finally( () => {
			if ( current ) setIsSetupWizardLoaded( true );
		} );
		return () => { current = false; };
	}, [ isAuthRequired ] );

	const closeSetupWizard = () => setIsSetupWizardOpen( false );
	// The assistant saves its step and choices on the server while it is open: reload them before
	// reopening, so it does not restart from the state read when the page loaded.
	const resumeSetupWizard = async () => {
		if ( isSetupWizardResuming ) {
			return;
		}
		setIsSetupWizardResuming( true );
		try {
			const refreshed = await fetchAdminJson( '/admin/setup-wizard' );
			if ( isSetupWizardMountedRef.current && refreshed?.state ) {
				setSetupWizard( ( current ) => ( { ...current, ...refreshed } ) );
			}
		} catch ( error ) {
			// Reopen with the state already loaded.
		} finally {
			if ( isSetupWizardMountedRef.current ) {
				setIsSetupWizardResuming( false );
				setIsSetupWizardOpen( true );
			}
		}
	};
	const completeSetupWizard = () => {
		persistSetupWizardCompletedFlash();
		reloadAdminPage();
	};

	useEffect( () => {
		if ( hasRequestedPanel || requestedPanel === currentPanel ) {
			return;
		}

		logger.warn( 'Requested admin panel is unavailable', {
			action: 'admin.panel_unavailable',
			requestedPanel,
			fallbackPanel: firstVisiblePanel,
			advancedStatsEnabled:
				ADMIN_CONFIG?.settings?.advanced_stats_enabled,
			visiblePanels: visiblePanels.map( ( panel ) => panel.name ),
		} );

		const fallbackUrl = getAdminPanelUrl( firstVisiblePanel );
		if ( fallbackUrl && typeof window !== 'undefined' ) {
			window.location.replace( fallbackUrl );
		}
	}, [
		hasRequestedPanel,
		requestedPanel,
		currentPanel,
		firstVisiblePanel,
		logger,
		visiblePanels,
	] );

	useEffect( () => {
		setupGlobalErrorHandlers( logger );
		logger.info( 'Loading admin interface', {
			action: 'admin.init',
			traceId: createTraceId(),
			context: getRuntimeDiagnostics(),
		} );
	}, [ logger ] );

	const moveHeaderNotices = useCallback( () => {
		const noticesContainer = noticesContainerRef.current;
		const headingNotices = Array.from(
			document.querySelectorAll( HEADING_NOTICE_SELECTOR )
		);

		if ( ! noticesContainer ) {
			setHasFreemiusNotices( headingNotices.length > 0 );
			return;
		}

		headingNotices.forEach( ( noticeElement ) => {
			noticesContainer.append( noticeElement );
		} );

		setHasFreemiusNotices(
			noticesContainer.querySelectorAll( '.notice, .fs-notice' ).length >
				0
		);
	}, [] );

	useEffect( () => {
		// Runs again when the notices container appears or disappears, so the
		// pending notices move into it and dismissed notices hide it.
		moveHeaderNotices();

		const MutationObserverClass = window.MutationObserver;

		if ( ! MutationObserverClass ) {
			return undefined;
		}

		// Notices are only moved from the direct children of the heading (where
		// WordPress places admin notices after the first title): observe the
		// heading and the notices container instead of every DOM change of
		// the page.
		const observer = new MutationObserverClass( moveHeaderNotices );
		[ headingRef.current, noticesContainerRef.current ].forEach(
			( element ) => {
				if ( element ) {
					observer.observe( element, { childList: true } );
				}
			}
		);

		return () => {
			observer.disconnect();
		};
	}, [ hasFreemiusNotices, moveHeaderNotices ] );

	const onReloadApp = () => {
		reloadForAuthRequired();
	};

	if ( ! ADMIN_CONFIG ) {
		return (
			<Notice status="error" isDismissible={ false }>
				{ __(
					'Missing admin configuration.',
					'bimbeau-privacy-analytics'
				) }
			</Notice>
		);
	}

	const authDiagnostics =
		debugEnabled && authRequiredError
			? [
					authRequiredError.status
						? `status: ${ authRequiredError.status }`
						: '',
					authRequiredError.code
						? `code: ${ authRequiredError.code }`
						: '',
					authRequiredError.endpoint
						? `endpoint: ${ authRequiredError.endpoint }`
						: '',
			  ]
					.filter( Boolean )
					.join( ' | ' )
			: '';

	const reconnectContent = (
		<Notice status="error" isDismissible={ false }>
			<div className="bbpa-admin-app__auth-required">
				<p>
					{ authRequiredError?.message ||
						__(
							'Your WordPress session has expired. Reload this page.',
							'bimbeau-privacy-analytics'
						) }
				</p>
				{ authDiagnostics ? (
					<p className="bbpa-admin-app__auth-diagnostics">
						{ authDiagnostics }
					</p>
				) : null }
				<Button variant="primary" onClick={ onReloadApp }>
					{ authRequiredError?.actionLabel ||
						__(
							'Reload page',
							'bimbeau-privacy-analytics'
						) }
				</Button>
			</div>
		</Notice>
	);

	let panelContent = reconnectContent;

	if ( ! isAuthRequired ) {
		panelContent = PanelComponent ? (
			<PanelComponent
				panel={ {
					name: currentPanel,
					title: panelTitle,
					availability: currentPanelConfig?.availability || 'free',
				} }
				rangeSelection={ rangeSelection }
				setRangeSelection={ setRangeSelection }
				onRestartSetupWizard={ restartSetupWizard }
				isSetupWizardRestarting={ isSetupWizardRestarting }
			/>
		) : (
			<Notice status="warning" isDismissible={ false }>
				{ __(
					'No panel available for this screen.',
					'bimbeau-privacy-analytics'
				) }
			</Notice>
		);
	}

	return (
		<div
			className={ `bbpa-admin-app bbpa-admin-app--${ appContext }` }
			data-context={ appContext }
		>
			<div className="bbpa-admin-app__header">
				<div className="bbpa-admin-app__heading" ref={ headingRef }>
					<h1>
						<a
							className="bbpa-admin-app__title-link"
							href={ dashboardUrl }
						>
							{ HeaderBrand ? <HeaderBrand label={ headerTitle } /> : headerTitle }
						</a>
					</h1>
					{ pluginVersion ? (
						<span className="bbpa-admin-app__version">
							{ pluginVersionLabel }
						</span>
					) : null }
				</div>
				{ isRealtimeEnabled ? (
					<Button
						variant="primary"
						className="bbpa-admin-app__realtime-button"
						href={ realtimeUrl }
						aria-label={ realtimeAccessibleLabel }
					>
						<FeatureIcon
							name="activity"
							className="bbpa-admin-app__realtime-button-icon"
							size={ 20 }
						/>
						<span
							className="bbpa-admin-app__realtime-button-label"
							aria-hidden="true"
						>
							<span>
								{ isRealtimeSkeletonVisible ? (
									<span className="bbpa-admin-app__realtime-button-skeleton" />
								) : null }
								{ realtimeLabel }
							</span>
							<span className="bbpa-admin-app__realtime-button-hint">
								{ __( 'right now', 'bimbeau-privacy-analytics' ) }
							</span>
						</span>
						<span
							className="bbpa-admin-app__realtime-button-count"
							aria-hidden="true"
						>
							{ isRealtimeSkeletonVisible
								? '–'
								: formattedRealtimeVisitors }
						</span>
					</Button>
				) : null }
				{ ! PANELS_WITHOUT_PERIOD.includes( currentPanel ) ? <div className="bbpa-admin-app__period-filter">
					<PeriodFilter
						value={ rangeSelection }
						onChange={ setRangeSelection }
						isCompact
					/>
				</div> : null }
			</div>
			{ hasFreemiusNotices ? (
				<div
					className="bbpa-admin-app__notices"
					ref={ noticesContainerRef }
				/>
			) : null }
			{ extensionNotices }
			{ isSetupWizardLoaded && setupWizard && setupWizard.state?.status !== 'completed' && ! isSetupWizardOpen ? (
				<Notice status="info" isDismissible={ false }>
					<strong>{ __( 'Complete the initial configuration', 'bimbeau-privacy-analytics' ) }</strong>
					<p>{ __( 'Finish configuring tracking, local geolocation, and optional referrer favicons.', 'bimbeau-privacy-analytics' ) }</p>
					<Button variant="secondary" onClick={ resumeSetupWizard } isBusy={ isSetupWizardResuming } disabled={ isSetupWizardResuming }>{ __( 'Resume configuration', 'bimbeau-privacy-analytics' ) }</Button>
				</Notice>
			) : null }
			{ setupNotice ? <Notice status={ setupNotice.status } isDismissible onRemove={ () => setSetupNotice( false ) }>{ setupNotice.message }</Notice> : null }
			{ ! isAuthRequired && currentPanel !== 'settings' ? (
				<CmpCheckNotice
					status={ ADMIN_CONFIG?.settings?.cmpCheckStatus || '' }
				/>
			) : null }
			{ shouldShowMissingGeoIpDatabaseNotice ? (
				<Notice status="warning" isDismissible={ false }>
					<strong>
						{ __(
							'GeoIP database not installed',
							'bimbeau-privacy-analytics'
						) }
					</strong>
					<p>
						{ __(
							'Location reports are unavailable until the local GeoIP database has been downloaded. Download it from the Geolocation settings page.',
							'bimbeau-privacy-analytics'
						) }
					</p>
					<Button
						variant="secondary"
						href={ geolocationSettingsUrl }
					>
						{ __(
							'Open geolocation settings',
							'bimbeau-privacy-analytics'
						) }
					</Button>
				</Notice>
			) : null }
			<div className="bbpa-admin-app__body">
				{ Navigation ? <Navigation panels={ visiblePanels } currentPanel={ currentPanel } settings={ ADMIN_CONFIG?.settings } /> : null }
				<div className="bbpa-admin-app__panel-content">
					{ panelContent }
				</div>
			</div>
			{ pluginVersion ? (
				<div className="bbpa-admin-app__footer">
					<span className="bbpa-admin-app__version bbpa-admin-app__version--footer">
						{ pluginVersionLabel }
					</span>
				</div>
			) : null }
			{ isSetupWizardOpen && setupWizard ? <SetupWizard initial={ setupWizard } onClose={ closeSetupWizard } onComplete={ completeSetupWizard } /> : null }
		</div>
	);
};

export default AdminAppCore;
