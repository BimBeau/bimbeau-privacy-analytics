import {
	createContext,
	useContext,
	useEffect,
	useId,
	useRef,
	useState,
} from '@wordpress/element';
import { Button } from '@wordpress/components';
import { __, sprintf } from '@wordpress/i18n';
import { LuChevronDown, LuX } from 'react-icons/lu';

import Notice from '../BrandNotice';
import Fold from '../Fold';
import {
	downloadGeoIpDatabase,
	postWizard,
	saveSettings,
	SetupStepDescription,
	SkipGeolocationDialog,
} from '.';

// The finished list stays long enough to be read before it leaves.
const FINISHED_DURATION = 1600;

const CHOICE_SETTINGS = {
	advanced_stats: 'advanced_stats_enabled',
	referrer_favicons: 'referrer_favicons_enabled',
};

/**
 * Setup state loaded by the admin shell: `{ setup, onChange, onOpenAssistant, isAssistantOpening }`,
 * or null when nothing is left to configure.
 */
export const SetupChecklistContext = createContext( null );

/**
 * Whether a point is settled: a choice made here or in the assistant, or a setting already changed
 * from the settings screen. A choice made in an unfinished assistant is not applied yet, so an
 * accepted option only counts once its setting is on.
 *
 * @param {Object} setup  Setup state.
 * @param {string} choice Choice name.
 * @return {boolean} Whether the point is settled.
 */
const isSettled = ( setup, choice ) => {
	const isActive =
		choice === 'geoip_database'
			? setup?.geoip?.local_database_available === true
			: setup?.settings?.[ CHOICE_SETTINGS[ choice ] ] === true;

	return isActive || setup?.state?.choices?.[ choice ] === false;
};

/**
 * Points to settle, in the order of the assistant.
 *
 * @param {Object} setup Setup state.
 * @return {Array<Object>} Points.
 */
const getItems = ( setup ) => {
	const enabled = __( 'Enabled', 'bimbeau-privacy-analytics' );
	const disabled = __( 'Disabled', 'bimbeau-privacy-analytics' );

	return [
		{
			name: 'essential',
			title: __( 'Count page views', 'bimbeau-privacy-analytics' ),
			text: __(
				'Already active, no consent required',
				'bimbeau-privacy-analytics'
			),
			isDone: true,
		},
		{
			name: 'tracking',
			choice: 'advanced_stats',
			title: __( 'Advanced stats', 'bimbeau-privacy-analytics' ),
			text: __(
				'Visit path and time spent, after consent',
				'bimbeau-privacy-analytics'
			),
			result: setup.settings?.advanced_stats_enabled ? enabled : disabled,
			accept: __(
				'Enable advanced statistics',
				'bimbeau-privacy-analytics'
			),
			decline: __(
				'Keep essential statistics only',
				'bimbeau-privacy-analytics'
			),
		},
		{
			name: 'geolocation',
			choice: 'geoip_database',
			title: __( 'Visitor map', 'bimbeau-privacy-analytics' ),
			text: __(
				'Visitor countries, from a database kept on your server',
				'bimbeau-privacy-analytics'
			),
			result: setup.geoip?.local_database_available
				? __( 'Installed', 'bimbeau-privacy-analytics' )
				: __( 'Not installed', 'bimbeau-privacy-analytics' ),
			accept: __(
				'Download the GeoIP database',
				'bimbeau-privacy-analytics'
			),
			decline: __(
				'Continue without local geolocation',
				'bimbeau-privacy-analytics'
			),
		},
		{
			name: 'referrers',
			choice: 'referrer_favicons',
			title: __( 'Referring site icons', 'bimbeau-privacy-analytics' ),
			text: __(
				'Icons kept on your server',
				'bimbeau-privacy-analytics'
			),
			result: setup.settings?.referrer_favicons_enabled
				? enabled
				: disabled,
			accept: __( 'Show the icons', 'bimbeau-privacy-analytics' ),
			decline: __(
				'Continue without the icons',
				'bimbeau-privacy-analytics'
			),
		},
	].map( ( item ) => ( {
		...item,
		isDone: item.isDone || isSettled( setup, item.choice ),
	} ) );
};

const ChecklistCard = ( {
	setup,
	onChange,
	onOpenAssistant,
	isAssistantOpening,
	onLeave,
} ) => {
	const id = useId();
	const cardRef = useRef( null );
	const titleRef = useRef( null );
	const focusRef = useRef( null );
	const [ openItem, setOpenItem ] = useState( '' );
	const [ busy, setBusy ] = useState( '' );
	const [ error, setError ] = useState( null );
	const [ isSkipOpen, setIsSkipOpen ] = useState( false );
	const items = getItems( setup );
	const doneCount = items.filter( ( item ) => item.isDone ).length;
	const isFinished = doneCount === items.length;
	const isCompleted = setup.state?.status === 'completed';

	const complete = async () => {
		const { state } = await postWizard( 'complete' );
		onChange( { state } );
	};

	const run = async ( name, fallbackMessage, task ) => {
		const trigger = cardRef.current?.ownerDocument.activeElement;
		setBusy( name );
		setError( null );
		try {
			await task();
			// Nothing left to answer: the keyboard waits on the title until the card leaves. A list
			// that completes itself when the page opens takes the focus from nobody.
			if ( name !== 'complete' && ! focusRef.current ) {
				focusRef.current = titleRef.current;
			}
		} catch ( requestError ) {
			setError( {
				name,
				message: requestError?.message || fallbackMessage,
			} );
			setIsSkipOpen( false );
			focusRef.current = trigger;
		} finally {
			setBusy( '' );
		}
	};

	// Buttons are disabled during a request, which drops the focus: give it back afterwards.
	useEffect( () => {
		if ( ! busy ) {
			focusRef.current?.focus( { preventScroll: true } );
			focusRef.current = null;
		}
	}, [ busy ] );

	const saveError = __(
		'Unable to save this choice. Please try again.',
		'bimbeau-privacy-analytics'
	);

	/**
	 * Apply a choice: the setting first, then the same steps as the assistant, so either one can
	 * finish what the other started.
	 *
	 * @param {Object}  item       Point being settled.
	 * @param {boolean} isAccepted Whether the option is wanted.
	 */
	const choose = async ( item, isAccepted ) => {
		const change = {};
		const setting = CHOICE_SETTINGS[ item.choice ];

		if ( setting ) {
			const saved = await saveSettings( { [ setting ]: isAccepted } );
			if ( saved?.settings?.[ setting ] !== isAccepted ) {
				throw new Error( saveError );
			}
			change.settings = { ...setup.settings, [ setting ]: isAccepted };
		} else if ( isAccepted ) {
			await downloadGeoIpDatabase();
			change.geoip = { local_database_available: true };
		}

		await postWizard( 'set_choice', {
			choice: item.choice,
			value: isAccepted,
		} );
		if ( isAccepted && item.name === 'geolocation' ) {
			await postWizard( 'mark_geoip_downloaded' );
		}
		if ( isAccepted && item.name === 'referrers' ) {
			await postWizard( 'mark_favicons_enabled' );
		}

		const next = items.find(
			( other ) => ! other.isDone && other.name !== item.name
		);
		const { state } = next
			? await postWizard( 'set_step', { step: next.name } )
			: await postWizard( 'complete' );

		setIsSkipOpen( false );
		setOpenItem( '' );
		onChange( { ...change, state } );
		// The buttons of this point are leaving: the keyboard goes on with the next one.
		focusRef.current = document.getElementById( `${ id }-${ next?.name }` );
	};

	const settle = ( item, isAccepted ) =>
		run(
			item.name,
			isAccepted && item.name === 'geolocation'
				? __(
						'Unable to download the GeoIP database. Please try again.',
						'bimbeau-privacy-analytics'
				  )
				: saveError,
			() => choose( item, isAccepted )
		);

	// Everything can already be settled from the settings screen: the list then only says so.
	const completeRef = useRef( null );
	completeRef.current = () => run( 'complete', saveError, complete );
	useEffect( () => {
		if ( isFinished && ! isCompleted ) {
			completeRef.current();
		}
	}, [ isFinished, isCompleted ] );

	useEffect( () => {
		if ( ! isCompleted ) {
			return undefined;
		}
		const timer = window.setTimeout(
			onLeave,
			isFinished ? FINISHED_DURATION : 0
		);
		return () => window.clearTimeout( timer );
	}, [ isCompleted, isFinished, onLeave ] );

	// Beside the buttons that failed: the top of the card can be out of the screen.
	const errorNotice = error ? (
		<Notice status="error" isDismissible={ false }>
			{ error.message }
		</Notice>
	) : null;
	const geolocation = items.find( ( item ) => item.name === 'geolocation' );
	const progress = isFinished
		? __( 'Everything is ready', 'bimbeau-privacy-analytics' )
		: sprintf(
				/* translators: 1: number of settled points, 2: number of points. */
				__( '%1$d of %2$d', 'bimbeau-privacy-analytics' ),
				doneCount,
				items.length
		  );

	return (
		<section
			ref={ cardRef }
			className="bbpa-checklist"
			aria-labelledby={ `${ id }-title` }
		>
			<div className="bbpa-checklist__header">
				<svg
					className="bbpa-checklist__ring"
					width="44"
					height="44"
					viewBox="0 0 44 44"
					aria-hidden="true"
				>
					<circle cx="22" cy="22" r="18" />
					<circle
						cx="22"
						cy="22"
						r="18"
						pathLength="1"
						style={ {
							strokeDashoffset: 1 - doneCount / items.length,
						} }
					/>
				</svg>
				<div className="bbpa-checklist__heading">
					<h2 ref={ titleRef } id={ `${ id }-title` } tabIndex={ -1 }>
						{ __(
							'Finish the setup',
							'bimbeau-privacy-analytics'
						) }
					</h2>
					<p role="status">{ progress }</p>
				</div>
				{ ! isFinished ? (
					<Button
						className="bbpa-checklist__assistant"
						variant="tertiary"
						disabled={ Boolean( busy ) || isAssistantOpening }
						isBusy={ isAssistantOpening }
						onClick={ onOpenAssistant }
					>
						{ __(
							'Open the assistant',
							'bimbeau-privacy-analytics'
						) }
					</Button>
				) : null }
				<Button
					className="bbpa-checklist__dismiss"
					disabled={ Boolean( busy ) || isCompleted }
					label={ __(
						'Hide this list. The assistant stays available in the settings.',
						'bimbeau-privacy-analytics'
					) }
					onClick={ () => run( 'dismiss', saveError, complete ) }
				>
					<LuX size={ 18 } aria-hidden="true" />
				</Button>
			</div>
			{ error && error.name !== openItem ? errorNotice : null }
			<ul className="bbpa-checklist__items">
				{ items.map( ( item ) => {
					const isOpen = openItem === item.name && ! item.isDone;
					const content = (
						<>
							<span className="bbpa-checklist__mark">
								<svg
									width="16"
									height="16"
									viewBox="0 0 16 16"
									aria-hidden="true"
								>
									<path
										d="M3.5 8.5 6.6 11.6 12.5 5"
										pathLength="1"
									/>
								</svg>
							</span>
							<span className="bbpa-checklist__text">
								<strong>{ item.title }</strong>
								<span>
									{ item.isDone && item.result
										? item.result
										: item.text }
								</span>
							</span>
						</>
					);

					return (
						<li
							key={ item.name }
							className={ item.isDone ? 'is-done' : undefined }
						>
							{ item.isDone ? (
								<div className="bbpa-checklist__item">
									{ content }
								</div>
							) : (
								<button
									type="button"
									id={ `${ id }-${ item.name }` }
									className="bbpa-checklist__item"
									aria-expanded={ isOpen }
									disabled={ Boolean( busy ) }
									onClick={ () =>
										setOpenItem( isOpen ? '' : item.name )
									}
								>
									{ content }
									<LuChevronDown
										className="bbpa-checklist__chevron"
										size={ 18 }
										aria-hidden="true"
									/>
								</button>
							) }
							{ item.choice ? (
								<Fold isOpen={ isOpen }>
									<div className="bbpa-checklist__details">
										<SetupStepDescription
											step={ item.name }
										/>
										{ error?.name === item.name
											? errorNotice
											: null }
										<div className="bbpa-checklist__actions">
											<Button
												variant="primary"
												isBusy={ busy === item.name }
												disabled={ Boolean( busy ) }
												onClick={ () =>
													settle( item, true )
												}
											>
												{ item.accept }
											</Button>
											<Button
												variant="tertiary"
												disabled={ Boolean( busy ) }
												onClick={ () =>
													item.name === 'geolocation'
														? setIsSkipOpen( true )
														: settle( item, false )
												}
											>
												{ item.decline }
											</Button>
										</div>
									</div>
								</Fold>
							) : null }
						</li>
					);
				} ) }
			</ul>
			{ isSkipOpen ? (
				<SkipGeolocationDialog
					isBusy={ busy === 'geolocation' }
					onConfirm={ () => settle( geolocation, false ) }
					onCancel={ () => setIsSkipOpen( false ) }
				/>
			) : null }
		</section>
	);
};

/**
 * What is left to decide after the installation, on top of the dashboard.
 *
 * Nothing is blocked: essential statistics already count. Each point unfolds the explanations of
 * the assistant, ticks itself once settled, and the card folds away when everything is settled or
 * when it is dismissed. Sites whose setup is finished never see it.
 */
const SetupChecklist = () => {
	const context = useContext( SetupChecklistContext );
	const isPending = Boolean(
		context?.setup && context.setup.state?.status !== 'completed'
	);
	const [ isShown, setIsShown ] = useState( false );
	const setupRef = useRef( null );
	const leaveRef = useRef( () => {
		// The focused title leaves with the card. After a click there is no place to keep, and the
		// ring around the page title would only be a surprise.
		const title = document.querySelector( '.bbpa-admin-app__title-link' );
		const focused = title?.ownerDocument.activeElement;
		if (
			focused?.closest( '.bbpa-checklist' ) &&
			focused.matches( ':focus-visible' )
		) {
			title.focus( { preventScroll: true } );
		}
		setIsShown( false );
	} );

	useEffect( () => {
		if ( isPending ) {
			setIsShown( true );
		}
	}, [ isPending ] );

	// The card keeps its last state while it folds away.
	if ( context?.setup ) {
		setupRef.current = context.setup;
	}

	return (
		<Fold className="bbpa-checklist-slot" isOpen={ isShown }>
			{ setupRef.current ? (
				<ChecklistCard
					{ ...context }
					setup={ setupRef.current }
					onLeave={ leaveRef.current }
				/>
			) : null }
		</Fold>
	);
};

export default SetupChecklist;
