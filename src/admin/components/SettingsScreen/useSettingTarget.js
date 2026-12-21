import { useCallback, useEffect, useMemo, useState } from '@wordpress/element';

import {
	getSettingsIndex,
	SETTING_QUERY_ARG,
	SETTINGS_SECTION_QUERY_ARG,
} from '../../lib/settingsIndex';
import { prefersReducedMotion } from '../../lib/motion';
import { foldText } from '../../lib/textMatch';

// Same duration as the bbpa-setting-found animation (styles/settings-screen.css).
const HIGHLIGHT_DURATION = 2200;

// Time left to the blocks above a setting to receive their data and push it down.
const SETTLE_DURATION = 3000;
const SCROLL_STOP_EVENTS = [ 'wheel', 'touchstart', 'pointerdown', 'keydown' ];

/**
 * Change the arguments of the current address without adding a step to the history.
 *
 * @param {Object} changes Arguments; null removes one.
 */
export const updateAddress = ( changes ) => {
	const url = new URL( window.location.href );
	Object.entries( changes ).forEach( ( [ name, value ] ) => {
		if ( value === null ) {
			url.searchParams.delete( name );
		} else {
			url.searchParams.set( name, value );
		}
	} );
	window.history.replaceState( window.history.state, '', url );
};

/**
 * Element of a setting. A card that this screen does not own has no anchor: its field is then found
 * by its label.
 *
 * @param {Object}       setting Entry of getSettingsIndex().
 * @param {Element|null} root    Content of the section.
 * @return {Element|null} Element to show.
 */
const findSettingElement = ( setting, root ) => {
	const anchor =
		document.getElementById( setting.id ) ||
		( setting.fallbackId && document.getElementById( setting.fallbackId ) );
	if ( anchor ) {
		return anchor;
	}

	const wanted = foldText( setting.label ).trim();
	const label = Array.from(
		root?.querySelectorAll(
			'label, legend, h3, h4, .components-base-control__label'
		) || []
	).find( ( { textContent } ) => foldText( textContent ).trim() === wanted );

	return (
		label?.closest(
			'.components-base-control, .components-form-token-field, fieldset'
		) ||
		label?.parentElement ||
		null
	);
};

const showElement = ( element ) => {
	// A block too tall to be centred is read from its start.
	const isTall = element.offsetHeight > window.innerHeight * 0.5;
	element.scrollIntoView?.( {
		block: isTall ? 'start' : 'center',
		behavior: prefersReducedMotion() ? 'auto' : 'smooth',
	} );
};

/**
 * Bring an element on screen, and follow it while the content above it is still loading.
 *
 * @param {Element}      element Element to show.
 * @param {Element|null} root    Content whose height can still change.
 */
const followElement = ( element, root ) => {
	showElement( element );
	if ( ! root || ! window.ResizeObserver ) {
		return;
	}

	const startedAt = window.performance.now();
	const observer = new window.ResizeObserver( () => showElement( element ) );
	const stop = ( event ) => {
		// The key that opened the setting is still on its way to the window.
		if ( event?.timeStamp < startedAt ) {
			return;
		}
		observer.disconnect();
		window.clearTimeout( timer );
		SCROLL_STOP_EVENTS.forEach( ( name ) =>
			window.removeEventListener( name, stop )
		);
	};
	const timer = window.setTimeout( () => stop(), SETTLE_DURATION );
	observer.observe( root );
	// Any gesture gives the page back.
	SCROLL_STOP_EVENTS.forEach( ( name ) =>
		window.addEventListener( name, stop, { passive: true } )
	);
};

/**
 * Open the section of a setting, scroll to it and point it out.
 *
 * @param {Object}   args                 Arguments.
 * @param {string}   args.section         Section on screen.
 * @param {Function} args.onSectionChange Opens a section.
 * @param {boolean}  args.isReady         Whether the settings are on screen.
 * @param {Object}   args.contentRef      Ref of the section content.
 * @return {Function} goToSetting( id, { isInvalid } ).
 */
const useSettingTarget = ( {
	section,
	onSectionChange,
	isReady,
	contentRef,
} ) => {
	const settings = useMemo( () => getSettingsIndex(), [] );
	const [ target, setTarget ] = useState( () => {
		const id = new URLSearchParams( window.location.search || '' ).get(
			SETTING_QUERY_ARG
		);
		return id
			? { setting: settings.find( ( setting ) => setting.id === id ) }
			: null;
	} );

	const goToSetting = useCallback(
		( id, { isInvalid = false } = {} ) => {
			const setting = settings.find( ( item ) => item.id === id );
			if ( setting ) {
				onSectionChange( setting.section );
				setTarget( { setting, isInvalid } );
			}
		},
		[ onSectionChange, settings ]
	);

	useEffect( () => {
		if ( ! target || ! isReady ) {
			return;
		}
		const { setting, isInvalid } = target;
		if ( setting && setting.section !== section ) {
			onSectionChange( setting.section );
			return;
		}

		setTarget( null );
		updateAddress( {
			[ SETTING_QUERY_ARG ]: null,
			...( setting && {
				[ SETTINGS_SECTION_QUERY_ARG ]: setting.section,
			} ),
		} );
		const element =
			setting && findSettingElement( setting, contentRef.current );
		if ( ! element ) {
			return;
		}

		followElement( element, contentRef.current );
		const invalidField =
			isInvalid && element.querySelector( '[aria-invalid="true"]' );
		if ( invalidField ) {
			invalidField.focus( { preventScroll: true } );
			return;
		}

		// The block takes the focus, not its field: a phone would open its keyboard.
		if ( ! element.hasAttribute( 'tabindex' ) ) {
			element.setAttribute( 'tabindex', '-1' );
		}
		element.focus( { preventScroll: true } );
		element.classList.add( 'bbpa-setting-found' );
		window.setTimeout(
			() => element.classList.remove( 'bbpa-setting-found' ),
			HIGHLIGHT_DURATION
		);
	}, [ contentRef, isReady, onSectionChange, section, target ] );

	return goToSetting;
};

export default useSettingTarget;
