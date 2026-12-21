import { useCallback, useEffect, useState } from '@wordpress/element';
import { Button } from '@wordpress/components';
import { __ } from '@wordpress/i18n';

import FeatureIcon from '../icons/FeatureIcon';
import SearchDialog from './SearchDialog';

const isApplePlatform = () =>
	/mac|iphone|ipad|ipod/i.test( window.navigator?.platform || '' );

/**
 * Command palette of WordPress, when this version has one on admin screens.
 *
 * @return {Function|null} Opens it, or null.
 */
const getWordPressSearch = () => {
	try {
		const { open } = window.wp?.data?.dispatch?.( 'core/commands' ) || {};
		return typeof open === 'function' ? open : null;
	} catch {
		return null;
	}
};

/**
 * One search for the whole plugin: reports, pages, referring sites, places, settings.
 *
 * It opens with its button or Ctrl + K. WordPress uses the same keys: pressed again, they open its
 * own search, which is also the last entry of the list. They do nothing while a dialog is open.
 *
 * @param {Object}   props        Component props.
 * @param {Object[]} props.panels Screens the visitor can open.
 * @param {Object}   props.range  Date range the figures are read on.
 */
const GlobalSearch = ( { panels, range } ) => {
	const [ isOpen, setIsOpen ] = useState( false );
	const close = useCallback( () => setIsOpen( false ), [] );
	const openWordPressSearch = isOpen ? getWordPressSearch() : null;

	useEffect( () => {
		const onKeyDown = ( event ) => {
			if (
				event.key?.toLowerCase() !== 'k' ||
				! ( isApplePlatform() ? event.metaKey : event.ctrlKey ) ||
				event.altKey ||
				event.shiftKey ||
				event.defaultPrevented
			) {
				return;
			}

			if ( isOpen ) {
				// Let WordPress answer the second press.
				setIsOpen( false );
				return;
			}

			event.preventDefault();
			event.stopImmediatePropagation();
			// Opening it would close the dialog in progress, with what was typed in it.
			if ( ! document.querySelector( '[role="dialog"]' ) ) {
				setIsOpen( true );
			}
		};

		// Before the listener of WordPress.
		window.addEventListener( 'keydown', onKeyDown, true );
		return () => window.removeEventListener( 'keydown', onKeyDown, true );
	}, [ isOpen ] );

	return (
		<>
			<Button
				className="bbpa-global-search"
				aria-label={ __( 'Search', 'bimbeau-privacy-analytics' ) }
				aria-haspopup="dialog"
				aria-keyshortcuts={
					isApplePlatform() ? 'Meta+K' : 'Control+K'
				}
				onClick={ () => setIsOpen( true ) }
			>
				<FeatureIcon name="search" size={ 18 } />
				<kbd className="bbpa-kbd" aria-hidden="true">
					{ isApplePlatform() ? '⌘ K' : 'Ctrl K' }
				</kbd>
			</Button>
			{ isOpen ? (
				<SearchDialog
					panels={ panels }
					range={ range }
					onClose={ close }
					onSearchWordPress={
						openWordPressSearch
							? () => {
									close();
									openWordPressSearch();
							  }
							: null
					}
				/>
			) : null }
		</>
	);
};

export default GlobalSearch;
