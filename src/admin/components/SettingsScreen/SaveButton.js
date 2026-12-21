import {
	useEffect,
	useLayoutEffect,
	useRef,
	useState,
} from '@wordpress/element';
import { Button } from '@wordpress/components';
import { __, _n, sprintf } from '@wordpress/i18n';

import { getAdminLocale } from '../../lib/date';
import { formatNumber } from '../../lib/formatters';
import { animateElement } from '../../lib/motion';

// How long the button says "Saved" before it rests.
const SAVED_DURATION = 1600;

const formatTime = ( timestamp ) => {
	const date = new Date( timestamp );
	try {
		return new Intl.DateTimeFormat( getAdminLocale(), {
			timeStyle: 'short',
		} ).format( date );
	} catch {
		return new Intl.DateTimeFormat( undefined, {
			timeStyle: 'short',
		} ).format( date );
	}
};

const getStatusText = ( { changeCount, isSaving, savedAt } ) => {
	if ( isSaving ) {
		return '';
	}
	if ( changeCount > 0 ) {
		return sprintf(
			/* translators: %s: number of settings changed since the last save. */
			_n(
				'%s unsaved change',
				'%s unsaved changes',
				changeCount,
				'bimbeau-privacy-analytics'
			),
			formatNumber( changeCount )
		);
	}

	return savedAt
		? sprintf(
				/* translators: %s: time of the last save, for example 14:05. */
				__( 'Saved at %s', 'bimbeau-privacy-analytics' ),
				formatTime( savedAt )
		  )
		: '';
};

/**
 * The only save button of the Settings screen. It tells by itself what happens: at rest while
 * nothing changed, awake at the first change, busy while saving, then "Saved" and the time.
 *
 * At rest it keeps the keyboard focus (aria-disabled instead of disabled): a save would otherwise
 * send the focus back to the top of the page.
 *
 * @param {Object}      props             Component props.
 * @param {number}      props.changeCount Number of settings changed since the last save.
 * @param {boolean}     props.isBlocked   Whether something that must be saved is still loading.
 * @param {boolean}     props.isSaving    Whether a save is running.
 * @param {number|null} props.savedAt     Time of the last save, in milliseconds.
 * @param {Function}    props.onSave      Saves the settings.
 */
const SaveButton = ( {
	changeCount,
	isBlocked = false,
	isSaving,
	savedAt,
	onSave,
} ) => {
	const [ isJustSaved, setIsJustSaved ] = useState( false );
	const rootRef = useRef( null );
	const canSave = changeCount > 0 && ! isSaving && ! isBlocked;
	const wasAwake = useRef( canSave );

	useEffect( () => {
		if ( ! savedAt ) {
			return undefined;
		}

		setIsJustSaved( true );
		const timer = window.setTimeout(
			() => setIsJustSaved( false ),
			SAVED_DURATION
		);

		return () => window.clearTimeout( timer );
	}, [ savedAt ] );

	// The button wakes up once, at the first change.
	useLayoutEffect( () => {
		if ( canSave && ! wasAwake.current ) {
			animateElement(
				rootRef.current?.querySelector( '.bbpa-settings__save' ),
				[
					{ transform: 'scale(1)' },
					{ transform: 'scale(1.06)' },
					{ transform: 'scale(1)' },
				],
				{ duration: 280 }
			);
		}
		wasAwake.current = canSave;
	}, [ canSave ] );

	const isSavedShown = isJustSaved && ! isSaving && changeCount === 0;
	let state = 'rest';
	let label = __( 'Save', 'bimbeau-privacy-analytics' );
	if ( isSaving ) {
		state = 'saving';
		label = __( 'Saving…', 'bimbeau-privacy-analytics' );
	} else if ( isSavedShown ) {
		state = 'saved';
		label = __( 'Saved', 'bimbeau-privacy-analytics' );
	} else if ( canSave ) {
		state = 'awake';
	}
	const statusText = getStatusText( { changeCount, isSaving, savedAt } );

	return (
		<div ref={ rootRef } className="bbpa-settings-save">
			<span
				key={ changeCount > 0 ? 'changes' : savedAt || 'none' }
				className="bbpa-settings-save__status"
			>
				{ statusText }
			</span>
			<span className="screen-reader-text" role="status">
				{ savedAt && changeCount === 0 && ! isSaving
					? __( 'Settings saved.', 'bimbeau-privacy-analytics' )
					: '' }
			</span>
			<Button
				className={ `bbpa-settings__save is-${ state }` }
				variant="primary"
				aria-label={
					state === 'rest' || state === 'awake'
						? __( 'Save settings', 'bimbeau-privacy-analytics' )
						: undefined
				}
				aria-disabled={ ! canSave }
				aria-busy={ isSaving }
				aria-keyshortcuts="Control+S Meta+S"
				// The longest text keeps its place, so the button never changes width.
				data-longest={ __( 'Saving…', 'bimbeau-privacy-analytics' ) }
				onClick={ canSave ? onSave : undefined }
			>
				<span className="bbpa-settings__save-content">
					{ state === 'saving' ? (
						<span
							className="bbpa-settings__save-spinner"
							aria-hidden="true"
						/>
					) : null }
					{ state === 'saved' ? (
						<svg
							className="bbpa-settings__save-check"
							viewBox="0 0 16 16"
							width="16"
							height="16"
							aria-hidden="true"
						>
							<path d="M3 8.5l3.2 3.2L13 5" pathLength="1" />
						</svg>
					) : null }
					<span className="bbpa-settings__save-label">{ label }</span>
				</span>
			</Button>
		</div>
	);
};

export default SaveButton;
