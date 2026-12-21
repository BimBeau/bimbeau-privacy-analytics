import {
	useEffect,
	useId,
	useLayoutEffect,
	useMemo,
	useRef,
	useState,
} from '@wordpress/element';
import { Modal } from '@wordpress/components';
import { __, _n, sprintf } from '@wordpress/i18n';

import { formatNumber } from '../../lib/formatters';
import { findMatch } from '../../lib/textMatch';
import FeatureIcon from '../icons/FeatureIcon';
import useSearchResults from './useSearchResults';

// Pause in the typing after which the lists are asked for.
const TYPING_PAUSE_MS = 180;
const GHOST_ROWS = [ 0, 1, 2 ];

const Highlighted = ( { text, query } ) => {
	const match = findMatch( text, query );

	return match ? (
		<>
			{ text.slice( 0, match[ 0 ] ) }
			<mark>{ text.slice( match[ 0 ], match[ 1 ] ) }</mark>
			{ text.slice( match[ 1 ] ) }
		</>
	) : (
		text
	);
};

/**
 * Dialog of the global search: a field, and its results by kind.
 *
 * @param {Object}        props                   Component props.
 * @param {Object[]}      props.panels            Screens the visitor can open.
 * @param {Object}        props.range             Date range of the figures.
 * @param {Function}      props.onClose           Closes the dialog.
 * @param {Function|null} props.onSearchWordPress Opens the search of WordPress, when it has one.
 */
const SearchDialog = ( { panels, range, onClose, onSearchWordPress } ) => {
	const baseId = useId();
	const inputRef = useRef( null );
	const listRef = useRef( null );
	const cursorRef = useRef( null );
	const [ query, setQuery ] = useState( '' );
	const [ asked, setAsked ] = useState( '' );
	const [ activeId, setActiveId ] = useState( null );
	const { groups, isLoading } = useSearchResults( {
		query,
		asked,
		panels,
		range,
	} );

	useEffect( () => {
		inputRef.current?.focus();
	}, [] );

	useEffect( () => {
		const timer = window.setTimeout(
			() => setAsked( query.trim() ),
			TYPING_PAUSE_MS
		);
		return () => window.clearTimeout( timer );
	}, [ query ] );

	const hasWordPressSearch = Boolean( onSearchWordPress );
	const allGroups = useMemo(
		() =>
			hasWordPressSearch
				? [
						...groups,
						{
							id: 'wordpress',
							items: [
								{
									id: 'wordpress',
									label: __(
										'Search all of WordPress',
										'bimbeau-privacy-analytics'
									),
									icon: 'search',
								},
							],
						},
				  ]
				: groups,
		[ groups, hasWordPressSearch ]
	);
	const items = allGroups.flatMap( ( group ) => group.items );
	const resultCount = groups.reduce(
		( total, group ) => total + group.items.length,
		0
	);
	// The first result is ready for Enter, unless another one was chosen and is still there. While the
	// first group loads, nothing is highlighted: the highlight does not start lower and jump up.
	const chosenIndex = items.findIndex( ( item ) => item.id === activeId );
	const isFirstWaiting = Boolean( allGroups[ 0 ]?.isWaiting );
	const activeIndex =
		chosenIndex < 0 && ! isFirstWaiting ? 0 : chosenIndex;
	const active = items[ activeIndex ] || null;
	const getOptionId = ( item ) =>
		`${ baseId }-option-${ items.indexOf( item ) }`;
	const getOption = ( item ) =>
		listRef.current?.querySelector( `[id="${ getOptionId( item ) }"]` );

	// One highlight for the whole list: it slides to the active line.
	useLayoutEffect( () => {
		const cursor = cursorRef.current;
		const option = listRef.current?.querySelector(
			'[role="option"][aria-selected="true"]'
		);
		if ( ! cursor ) {
			return;
		}

		cursor.style.opacity = option ? '1' : '0';
		if ( option ) {
			cursor.style.transform = `translateY(${ option.offsetTop }px)`;
			cursor.style.height = `${ option.offsetHeight }px`;
		}
	} );

	const move = ( step ) => {
		if ( ! items.length ) {
			return;
		}

		const next =
			items[
				( Math.max( activeIndex, step < 0 ? 0 : -1 ) +
					step +
					items.length ) %
					items.length
			];
		setActiveId( next.id );
		getOption( next )?.scrollIntoView?.( { block: 'nearest' } );
	};

	const onKeyDown = ( event ) => {
		if ( event.nativeEvent?.isComposing ) {
			return;
		}

		if ( event.key === 'ArrowDown' || event.key === 'ArrowUp' ) {
			event.preventDefault();
			move( event.key === 'ArrowDown' ? 1 : -1 );
		} else if ( event.key === 'Enter' && active ) {
			event.preventDefault();
			// A click, so that links behave the same with the mouse and the keyboard.
			getOption( active )?.dispatchEvent(
				new window.MouseEvent( 'click', {
					bubbles: true,
					cancelable: true,
					ctrlKey: event.ctrlKey,
					metaKey: event.metaKey,
				} )
			);
		}
	};

	const renderItem = ( item, icon ) => {
		const optionProps = {
			id: getOptionId( item ),
			role: 'option',
			'aria-selected': item === active,
			tabIndex: -1,
			className: 'bbpa-search__option',
			onMouseMove: () => setActiveId( item.id ),
		};
		const content = (
			<>
				<FeatureIcon name={ item.icon || icon } size={ 18 } />
				<span className="bbpa-search__label">
					<span>
						<Highlighted text={ item.label } query={ query } />
					</span>
					{ item.detail ? (
						<span className="bbpa-search__detail">
							<Highlighted text={ item.detail } query={ query } />
						</span>
					) : null }
				</span>
				{ item.value ? (
					<span className="bbpa-search__value">{ item.value }</span>
				) : null }
			</>
		);

		return item.href ? (
			<a
				key={ item.id }
				{ ...optionProps }
				href={ item.href }
				onClick={ ( event ) => {
					// A new tab leaves the search open.
					if ( ! event.ctrlKey && ! event.metaKey ) {
						onClose();
					}
				} }
			>
				{ content }
			</a>
		) : (
			<button
				key={ item.id }
				type="button"
				{ ...optionProps }
				onClick={ onSearchWordPress }
			>
				{ content }
			</button>
		);
	};

	return (
		<Modal
			title={ __( 'Search', 'bimbeau-privacy-analytics' ) }
			onRequestClose={ onClose }
			__experimentalHideHeader
			className="bbpa-search"
			overlayClassName="bbpa-search__overlay"
		>
			<div className="bbpa-search__body">
				<div className="bbpa-search__field">
					<FeatureIcon name="search" size={ 20 } />
					<input
						ref={ inputRef }
						type="text"
						role="combobox"
						aria-label={ __( 'Search', 'bimbeau-privacy-analytics' ) }
						aria-expanded="true"
						aria-autocomplete="list"
						aria-controls={ `${ baseId }-list` }
						aria-activedescendant={
							active ? getOptionId( active ) : undefined
						}
						autoComplete="off"
						autoCorrect="off"
						spellCheck="false"
						placeholder={ __(
							'Page, site, place, report',
							'bimbeau-privacy-analytics'
						) }
						value={ query }
						onChange={ ( event ) => {
							setQuery( event.target.value );
							setActiveId( null );
							listRef.current?.scrollTo?.( { top: 0 } );
						} }
						onKeyDown={ onKeyDown }
					/>
					<button
						type="button"
						className="bbpa-search__close"
						onClick={ onClose }
						aria-label={ __( 'Close', 'bimbeau-privacy-analytics' ) }
					>
						<kbd className="bbpa-kbd" aria-hidden="true">
							{ __( 'Esc', 'bimbeau-privacy-analytics' ) }
						</kbd>
						<FeatureIcon name="close" size={ 20 } />
					</button>
				</div>
				<div
					ref={ listRef }
					id={ `${ baseId }-list` }
					role="listbox"
					aria-label={ __( 'Results', 'bimbeau-privacy-analytics' ) }
					className="bbpa-search__list"
				>
					<span
						ref={ cursorRef }
						className="bbpa-search__cursor"
						aria-hidden="true"
					/>
					{ query.trim() && ! isLoading && resultCount === 0 ? (
						<p className="bbpa-search__empty">
							{ sprintf(
								/* translators: %s: words typed in the search field. */
								__(
									'Nothing for “%s” in this period',
									'bimbeau-privacy-analytics'
								),
								query.trim()
							) }
						</p>
					) : null }
					{ allGroups.map( ( group ) => (
						<div
							key={ group.id }
							role="group"
							aria-labelledby={
								group.title
									? `${ baseId }-group-${ group.id }`
									: undefined
							}
							className={ `bbpa-search__group bbpa-search__group--${ group.id }` }
						>
							{ group.title ? (
								<div
									id={ `${ baseId }-group-${ group.id }` }
									className="bbpa-search__group-title"
								>
									{ group.title }
								</div>
							) : null }
							{ group.isWaiting
								? GHOST_ROWS.map( ( row ) => (
										<div
											key={ row }
											className="bbpa-search__ghost"
											style={ { '--bbpa-order': row } }
											aria-hidden="true"
										>
											<span />
										</div>
								  ) )
								: group.items.map( ( item ) =>
										renderItem( item, group.icon )
								  ) }
						</div>
					) ) }
				</div>
				<span className="screen-reader-text" aria-live="polite">
					{ query.trim() && ! isLoading
						? sprintf(
								/* translators: %s: number of results. */
								_n(
									'%s result',
									'%s results',
									resultCount,
									'bimbeau-privacy-analytics'
								),
								formatNumber( resultCount )
						  )
						: '' }
				</span>
			</div>
		</Modal>
	);
};

export default SearchDialog;
