import { useCallback, useEffect, useLayoutEffect, useRef, useState } from '@wordpress/element';
import { _n, sprintf } from '@wordpress/i18n';

import { getCountryLabel } from '../../lib/countryNames';
import { formatNumber } from '../../lib/formatters';
import { animateElement } from '../../lib/motion';
import useRequestedCountry from '../../lib/requestedCountry';

import GeoMapSummary from '../GeoRankingList/GeoMapSummary';
import WorldMap from '../WorldMap';


// The country of a row, from any point of it.
const getRowCountry = ( event ) =>
	event.target.closest?.( 'tr' )?.querySelector( '[data-country]' )?.dataset.country || '';

// Only the keyboard lights the focused country: with a mouse, the pointer already tells which one.
const isKeyboardFocus = ( element ) => {
	try {
		return element.matches( ':focus-visible' );
	} catch ( error ) {
		return true;
	}
};

/**
 * Content of the side column: the countries leave on one side, the cities of the chosen country come
 * from the other.
 *
 * @param {Object}  props          Component props.
 * @param {boolean} props.isDetail Whether the content belongs to a country.
 * @param {Element} props.children List.
 */
const SlidingList = ( { isDetail, children } ) => {
	const ref = useRef( null );
	const wasDetail = useRef( isDetail );

	useLayoutEffect( () => {
		if ( wasDetail.current === isDetail ) {
			return;
		}
		wasDetail.current = isDetail;
		animateElement( ref.current, [
			{ opacity: 0, transform: `translateX(${ isDetail ? 28 : -28 }px)` },
			{ opacity: 1, transform: 'none' },
		] );
	}, [ isDetail ] );

	return <div ref={ ref }>{ children }</div>;
};

/**
 * Countries map and the list of the countries, linked both ways: pointing a country lights it on the
 * other side, choosing it flies the map there and shows its figures.
 *
 * @param {Object}   props                     Component props.
 * @param {Object}   props.range               Reporting range.
 * @param {Object}   props.data                Countries report, as the map reads it.
 * @param {Object[]} props.items               Countries: `{ id, label, countryCode, value }`.
 * @param {number}   props.totalVisitors       Visitors of the period.
 * @param {boolean}  props.isLoading           Whether the first values are loading.
 * @param {boolean}  props.isRefreshing        Whether the values shown are about to be replaced.
 * @param {Object}   props.error               Error of the request.
 * @param {string}   props.emptyLabel          Text shown without any country.
 * @param {string}   props.unknownCountryLabel Name of an unknown country.
 * @param {Function} props.renderList          Draws the list of the countries, from the chosen country and
 *                                             the pointed one. An element with `data-country` in a row
 *                                             links that row to the map.
 */
const CountryMap = ( {
	range,
	data,
	items,
	totalVisitors,
	isLoading,
	isRefreshing,
	error,
	emptyLabel,
	unknownCountryLabel,
	renderList,
} ) => {
	const containerRef = useRef( null );
	const [ selectedCode, setSelectedCode ] = useState( '' );
	const [ hoveredCode, setHoveredCode ] = useState( '' );
	const lastSelectedCode = useRef( '' );
	const hadFocus = useRef( false );

	const selectCountry = useCallback( ( code ) => {
		const container = containerRef.current;
		hadFocus.current = Boolean(
			container?.contains( container.ownerDocument.activeElement )
		);
		setHoveredCode( '' );
		setSelectedCode( code );

		// On a phone the list is under the map: the flight must be seen.
		if ( container && container.getBoundingClientRect().top < 0 ) {
			container.scrollIntoView?.( { block: 'start', behavior: 'smooth' } );
		}
	}, [] );
	const leaveCountry = useCallback( () => selectCountry( '' ), [ selectCountry ] );

	// A link asked for a country: go there once the countries are known, if it has visitors.
	const requestedCode = useRequestedCountry();
	const isRequestPending = useRef( Boolean( requestedCode ) );
	useEffect( () => {
		if ( ! isRequestPending.current || isLoading || ! data ) {
			return;
		}
		isRequestPending.current = false;
		if ( items.some( ( item ) => item.id === requestedCode && item.value > 0 ) ) {
			setSelectedCode( requestedCode );
		}
	}, [ data, isLoading, items, requestedCode ] );

	// The button that had the focus may be gone with its list: the focus goes to the way back, then
	// returns to the country it came from.
	useEffect( () => {
		const container = containerRef.current;
		const previousCode = lastSelectedCode.current;
		lastSelectedCode.current = selectedCode;
		if (
			! container ||
			previousCode === selectedCode ||
			! hadFocus.current ||
			container.contains( container.ownerDocument.activeElement )
		) {
			return;
		}
		const target = selectedCode
			? container.querySelector( '.bbpa-geo-map-summary__back' )
			: container.querySelector( `button[data-country="${ previousCode }"]` );
		target?.focus( { preventScroll: true } );
	}, [ selectedCode ] );

	const handleKeyDown = ( event ) => {
		if ( event.key === 'Escape' && selectedCode ) {
			event.stopPropagation();
			leaveCountry();
		}
	};

	let cities = null;
	

	const selectedItem = selectedCode
		? items.find( ( item ) => item.id === selectedCode )
		: null;
	const countryCount = items.filter( ( item ) => item.value > 0 ).length;
	const visitors = selectedItem?.value || 0;
	// A country without visitors in a new period stays chosen, at zero.
	const country = selectedCode
		? {
				code: selectedCode,
				label: selectedItem?.label || getCountryLabel( selectedCode ),
				visitors,
				share: totalVisitors > 0 ? visitors / totalVisitors : 0,
		  }
		: null;

	return (
		<div
			ref={ containerRef }
			className={ `bbpa-country-map bbpa-refreshing${
				isRefreshing ? ' is-refreshing' : ''
			}` }
			onKeyDown={ handleKeyDown }
		>
			<WorldMap
				range={ range }
				emptyLabel={ emptyLabel }
				emptyStateNoticeStatus="warning"
				unknownCountryLabel={ unknownCountryLabel }
				dataOverride={ data }
				isLoadingOverride={ isLoading }
				errorOverride={ error }
				selectedCountry={ selectedCode }
				hoveredCountry={ hoveredCode }
				countryCities={ cities?.rows }
				onCountrySelect={ selectCountry }
				onCountryHover={ setHoveredCode }
				topLeftOverlay={
					<GeoMapSummary
						visitors={ totalVisitors }
						placeLabel={ sprintf(
							/* translators: %s: number of countries. */
							_n( '%s country', '%s countries', countryCount, 'bimbeau-privacy-analytics' ),
							formatNumber( countryCount )
						) }
						country={ country }
						onBack={ leaveCountry }
					/>
				}
				asideSlot={
					<SlidingList isDetail={ Boolean( cities ) }>
						{ /* The countries stay behind the cities, with their search and their page. */ }
						<div
							className="bbpa-country-map__list bbpa-listing-region bbpa-dataviews"
							hidden={ Boolean( cities ) }
							onClick={ ( event ) => {
								const code = getRowCountry( event );
								if ( code ) {
									selectCountry( code === selectedCode ? '' : code );
								}
							} }
							onMouseOver={ ( event ) => setHoveredCode( getRowCountry( event ) ) }
							onMouseLeave={ () => setHoveredCode( '' ) }
							onFocus={ ( event ) =>
								isKeyboardFocus( event.target ) &&
								setHoveredCode( getRowCountry( event ) )
							}
							onBlur={ () => setHoveredCode( '' ) }
						>
							{ renderList( selectedCode, hoveredCode ) }
						</div>
						{  }
					</SlidingList>
				}
			/>
		</div>
	);
};

export default CountryMap;
