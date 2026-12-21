import {
	useEffect,
	useLayoutEffect,
	useRef,
	useState,
} from '@wordpress/element';
import { __, _n, sprintf } from '@wordpress/i18n';
import {
	LuBellRing,
	LuChevronDown,
	LuMail,
	LuMapPin,
	LuMousePointerClick,
	LuSearch,
	LuShieldCheck,
	LuSlidersHorizontal,
	LuSmartphone,
	LuWrench,
	LuX,
} from 'react-icons/lu';

import { formatNumber } from '../../lib/formatters';
import {
	getSettingsIndex,
	SETTINGS_SECTION_QUERY_ARG,
} from '../../lib/settingsIndex';
import { searchSettings, splitMatches } from './search';
import { updateAddress } from './useSettingTarget';

const SECTION_ICONS = {
	general: LuSlidersHorizontal,
	tracking: LuShieldCheck,
	geolocation: LuMapPin,
	
	maintenance: LuWrench,
};

const SectionIcon = ( { name, size = 18 } ) => {
	const Icon = SECTION_ICONS[ name ] || LuSlidersHorizontal;

	return <Icon size={ size } aria-hidden="true" />;
};

const getTabId = ( name ) => `bbpa-settings-tab-${ name }`;
const PANEL_ID = 'bbpa-settings-section';

/**
 * Index reached with the keyboard in a list, or -1 when the key does not move.
 *
 * @param {string} key    Pressed key.
 * @param {number} index  Current position.
 * @param {number} length Number of items.
 * @return {number} New position.
 */
const getNextIndex = ( key, index, length ) => {
	switch ( key ) {
		case 'ArrowDown':
			return ( index + 1 ) % length;
		case 'ArrowUp':
			return ( index - 1 + length ) % length;
		case 'Home':
			return 0;
		case 'End':
			return length - 1;
		default:
			return -1;
	}
};

const Highlighted = ( { text, query } ) =>
	splitMatches( text, query ).map( ( part, index ) =>
		part.isMatch ? (
			<mark key={ index }>{ part.text }</mark>
		) : (
			<span key={ index }>{ part.text }</span>
		)
	);

const SearchResults = ( { query, results, onSelect } ) => (
	<ul className="bbpa-settings-results">
		{ results.map( ( setting, index ) => (
			<li
				key={ setting.id }
				className="bbpa-rise"
				style={ { '--bbpa-order': index } }
			>
				<button
					type="button"
					className="bbpa-settings-results__item"
					onClick={ () => onSelect( setting ) }
				>
					<span className="bbpa-settings-results__label">
						<Highlighted text={ setting.label } query={ query } />
					</span>
					{ setting.help ? (
						<span className="bbpa-settings-results__help">
							<Highlighted
								text={ setting.help }
								query={ query }
							/>
						</span>
					) : null }
					<span className="bbpa-settings-results__section">
						<SectionIcon name={ setting.section } size={ 14 } />
						{ setting.sectionTitle }
					</span>
				</button>
			</li>
		) ) }
	</ul>
);

/**
 * Frame of the Settings screen: the sections in a menu, a search in all of them, and one save
 * button that stays at the same place.
 *
 * @param {Object}   props                 Component props.
 * @param {Array}    props.sections        Entries of getSettingsSections().
 * @param {string}   props.section         Name of the section on screen.
 * @param {Function} props.onSectionChange Opens a section.
 * @param {Function} props.onSelectSetting Opens the setting with this id.
 * @param {Element}  props.saveButton      Save button and its state.
 * @param {Element}  props.notice          Problem to show next to the save button.
 * @param {Object}   props.contentRef      Ref of the section content.
 * @param {Element}  props.children        Section content.
 */
const SettingsScreen = ( {
	sections,
	section,
	onSectionChange,
	onSelectSetting,
	saveButton,
	notice,
	contentRef,
	children,
} ) => {
	const [ query, setQuery ] = useState( '' );
	const screenRef = useRef( null );
	const searchRef = useRef( null );
	const tabListRef = useRef( null );
	const isSearching = query.trim() !== '';
	const results = isSearching
		? searchSettings( query, getSettingsIndex(), sections )
		: [];
	const currentSection =
		sections.find( ( { name } ) => name === section ) || sections[ 0 ];

	// Place the marker behind the selected section. The stylesheet moves it.
	useLayoutEffect( () => {
		const list = tabListRef.current;
		const place = () => {
			const tab = list?.querySelector( '[aria-selected="true"]' );
			if ( ! tab ) {
				return;
			}
			list.style.setProperty(
				'--bbpa-marker-top',
				`${ tab.offsetTop }px`
			);
			list.style.setProperty(
				'--bbpa-marker-height',
				`${ tab.offsetHeight }px`
			);
		};
		place();

		const sizes = window.ResizeObserver
			? new window.ResizeObserver( place )
			: null;
		if ( list ) {
			sizes?.observe( list );
		}

		return () => sizes?.disconnect();
	}, [ section, sections.length ] );

	// The marker appears in place: it only slides from the second section on.
	useEffect( () => {
		const frame = window.requestAnimationFrame?.( () =>
			tabListRef.current?.classList.add( 'has-marker' )
		);

		return () => window.cancelAnimationFrame?.( frame );
	}, [] );

	const openSection = ( name ) => {
		setQuery( '' );
		if ( name === section ) {
			return;
		}
		onSectionChange( name );
		updateAddress( { [ SETTINGS_SECTION_QUERY_ARG ]: name } );
		// A new section is read from its first setting.
		const screen = screenRef.current;
		if ( screen && screen.getBoundingClientRect().top < 0 ) {
			screen.scrollIntoView?.( { block: 'start' } );
		}
	};

	const selectSetting = ( setting ) => {
		setQuery( '' );
		onSelectSetting( setting.id );
	};

	const onTabKeyDown = ( event ) => {
		const index = sections.findIndex( ( { name } ) => name === section );
		const nextIndex = getNextIndex( event.key, index, sections.length );
		if ( nextIndex < 0 ) {
			return;
		}
		event.preventDefault();
		openSection( sections[ nextIndex ].name );
		document
			.getElementById( getTabId( sections[ nextIndex ].name ) )
			?.focus();
	};

	const onSearchKeyDown = ( event ) => {
		if ( event.key === 'Escape' && query ) {
			event.preventDefault();
			setQuery( '' );
		} else if ( event.key === 'Enter' && results.length > 0 ) {
			event.preventDefault();
			selectSetting( results[ 0 ] );
		} else if ( event.key === 'ArrowDown' && results.length > 0 ) {
			event.preventDefault();
			screenRef.current
				?.querySelector( '.bbpa-settings-results__item' )
				?.focus();
		}
	};

	const onResultsKeyDown = ( event ) => {
		const items = Array.from(
			event.currentTarget.querySelectorAll(
				'.bbpa-settings-results__item'
			)
		);
		const index = items.indexOf( event.target );
		if (
			event.key === 'Escape' ||
			( event.key === 'ArrowUp' && ! index )
		) {
			event.preventDefault();
			searchRef.current?.focus();
			return;
		}
		const nextIndex = getNextIndex( event.key, index, items.length );
		if ( index >= 0 && nextIndex >= 0 ) {
			event.preventDefault();
			items[ nextIndex ].focus();
		}
	};

	const searchLabel = __( 'Find a setting', 'bimbeau-privacy-analytics' );
	const resultsLabel =
		results.length > 0
			? sprintf(
					/* translators: %s: number of settings found by the search. */
					_n(
						'%s setting found',
						'%s settings found',
						results.length,
						'bimbeau-privacy-analytics'
					),
					formatNumber( results.length )
			  )
			: __( 'No setting found', 'bimbeau-privacy-analytics' );

	return (
		<div
			ref={ screenRef }
			className={ `bbpa-settings-screen${
				isSearching ? ' is-searching' : ''
			}` }
		>
			<div className="bbpa-settings-menu">
				<div className="bbpa-settings-search">
					<LuSearch
						className="bbpa-settings-search__icon"
						size={ 17 }
						aria-hidden="true"
					/>
					<input
						ref={ searchRef }
						type="search"
						className="bbpa-settings-search__input"
						placeholder={ searchLabel }
						aria-label={ searchLabel }
						autoComplete="off"
						value={ query }
						onChange={ ( event ) => setQuery( event.target.value ) }
						onKeyDown={ onSearchKeyDown }
					/>
					{ query ? (
						<button
							type="button"
							className="bbpa-settings-search__clear"
							aria-label={ __(
								'Clear the search',
								'bimbeau-privacy-analytics'
							) }
							onClick={ () => {
								setQuery( '' );
								searchRef.current?.focus();
							} }
						>
							<LuX size={ 16 } aria-hidden="true" />
						</button>
					) : null }
				</div>
				<div
					ref={ tabListRef }
					className="bbpa-settings-sections"
					role="tablist"
					aria-orientation="vertical"
					aria-label={ __(
						'Settings sections',
						'bimbeau-privacy-analytics'
					) }
					tabIndex={ -1 }
					onKeyDown={ onTabKeyDown }
				>
					<span
						className="bbpa-settings-sections__marker"
						aria-hidden="true"
					/>
					{ sections.map( ( { name, title } ) => (
						<button
							key={ name }
							type="button"
							role="tab"
							id={ getTabId( name ) }
							className="bbpa-settings-sections__item"
							aria-selected={ name === section }
							aria-controls={ PANEL_ID }
							tabIndex={ name === section ? 0 : -1 }
							onClick={ () => openSection( name ) }
						>
							<SectionIcon name={ name } />
							<span>{ title }</span>
						</button>
					) ) }
				</div>
			</div>
			<div className="bbpa-settings-main">
				<div className="bbpa-settings-bar">
					<div className="bbpa-settings-bar__row">
						<h2
							className="bbpa-settings-bar__title"
							aria-live={ isSearching ? 'polite' : undefined }
						>
							{ isSearching
								? resultsLabel
								: currentSection.title }
						</h2>
						{ /* Takes the place of the menu and of the title on phones. */ }
						<div className="bbpa-settings-bar__select">
							<SectionIcon name={ currentSection.name } />
							{ /* A long title wraps here; a native list would cut it. */ }
							<span aria-hidden="true">
								{ currentSection.title }
							</span>
							<LuChevronDown size={ 18 } aria-hidden="true" />
							<select
								aria-label={ __(
									'Settings section',
									'bimbeau-privacy-analytics'
								) }
								value={ currentSection.name }
								onChange={ ( event ) =>
									openSection( event.target.value )
								}
							>
								{ sections.map( ( { name, title } ) => (
									<option key={ name } value={ name }>
										{ title }
									</option>
								) ) }
							</select>
						</div>
						{ saveButton }
					</div>
					{ notice }
				</div>
				{ isSearching ? (
					// eslint-disable-next-line jsx-a11y/no-static-element-interactions -- Arrow keys move between the buttons it contains.
					<div
						className="bbpa-settings-results-area"
						onKeyDown={ onResultsKeyDown }
					>
						{ results.length > 0 ? (
							<SearchResults
								query={ query }
								results={ results }
								onSelect={ selectSetting }
							/>
						) : (
							<p className="bbpa-settings-results__empty">
								{ __(
									'Try another word: the search reads the name and the explanation of every setting.',
									'bimbeau-privacy-analytics'
								) }
							</p>
						) }
					</div>
				) : null }
				{ /* Stays in place during a search, so nothing typed or loaded is lost. */ }
				<div
					ref={ contentRef }
					id={ PANEL_ID }
					role="tabpanel"
					aria-labelledby={ getTabId( currentSection.name ) }
					hidden={ isSearching }
				>
					{ children }
				</div>
			</div>
		</div>
	);
};

export default SettingsScreen;
