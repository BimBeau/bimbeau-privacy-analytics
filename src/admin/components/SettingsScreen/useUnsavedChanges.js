import { useEffect, useRef } from '@wordpress/element';

/**
 * Protect what was changed and not saved yet: Ctrl+S (Cmd+S) saves it, and leaving the page asks
 * for a confirmation.
 *
 * @param {Object}        options            Options.
 * @param {boolean}       options.hasChanges Whether something remains to save.
 * @param {Function|null} options.onSave     Saves the settings, or null while it is not possible.
 */
const useUnsavedChanges = ( { hasChanges, onSave } ) => {
	// Read by a listener bound once.
	const context = useRef( null );
	context.current = { hasChanges, onSave };

	useEffect( () => {
		const onKeyDown = ( event ) => {
			const isSaveShortcut =
				( event.ctrlKey || event.metaKey ) &&
				! event.altKey &&
				! event.shiftKey &&
				event.key?.toLowerCase() === 's';
			// A dialog has its own buttons.
			if (
				! isSaveShortcut ||
				document.querySelector( '[role="dialog"]' )
			) {
				return;
			}

			// The browser would offer to save the page as a file.
			event.preventDefault();
			if ( context.current.hasChanges ) {
				context.current.onSave?.();
			}
		};
		document.addEventListener( 'keydown', onKeyDown );

		return () => document.removeEventListener( 'keydown', onKeyDown );
	}, [] );

	useEffect( () => {
		if ( ! hasChanges ) {
			return undefined;
		}

		// The browser writes the message itself.
		const onBeforeUnload = ( event ) => {
			event.preventDefault();
			event.returnValue = '';
		};
		window.addEventListener( 'beforeunload', onBeforeUnload );

		return () =>
			window.removeEventListener( 'beforeunload', onBeforeUnload );
	}, [ hasChanges ] );
};

export default useUnsavedChanges;
