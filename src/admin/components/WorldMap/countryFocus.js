/*
 * Country focus of the countries map: where the view flies when a country is chosen, and which
 * country lies under a click. Pure helpers, no React.
 */

const DEG = Math.PI / 180;
// The Mercator projection stretches to infinity at the poles.
const MAX_LATITUDE = 85;
// Share of the land area the view must show; overseas and far away parts are left out beyond it.
const MAIN_AREA_SHARE = 0.75;
// A smaller part (Corsica, Sicily) is kept in the view when the frame barely grows.
const NEARBY_GROWTH = 1.25;
// Share of the map a country fills once the view has arrived.
const FOCUS_FILL_RATIO = 0.7;
// A very small country keeps some of its neighbours around it.
export const COUNTRY_FOCUS_MAX_SCALE = 24;

/**
 * Mercator position of a coordinate for a sphere of radius 1, y going down like on screen.
 *
 * @param {number} longitude Longitude in degrees.
 * @param {number} latitude  Latitude in degrees.
 * @return {number[]} Position.
 */
export const projectMercator = ( longitude, latitude ) => {
	const bounded = Math.max( -MAX_LATITUDE, Math.min( MAX_LATITUDE, latitude ) );

	return [
		longitude * DEG,
		-Math.log( Math.tan( Math.PI / 4 + ( bounded * DEG ) / 2 ) ),
	];
};

/**
 * Coordinate of a Mercator position, the inverse of projectMercator().
 *
 * @param {number} x Horizontal position.
 * @param {number} y Vertical position.
 * @return {number[]} Longitude and latitude in degrees.
 */
export const unprojectMercator = ( x, y ) => [
	x / DEG,
	( 2 * Math.atan( Math.exp( -y ) ) - Math.PI / 2 ) / DEG,
];

const getPolygons = ( feature ) => {
	const { type, coordinates } = feature?.geometry || {};
	if ( ! Array.isArray( coordinates ) ) {
		return [];
	}
	if ( type === 'Polygon' ) {
		return [ coordinates ];
	}

	return type === 'MultiPolygon' ? coordinates : [];
};

// Area on the globe: the sine of the latitude cancels the stretch of the projection, which would
// make Svalbard weigh more than Norway.
const getRingArea = ( ring ) => {
	let area = 0;
	for ( let index = 0; index < ring.length; index++ ) {
		const [ lonA, latA ] = ring[ index ];
		const [ lonB, latB ] = ring[ ( index + 1 ) % ring.length ];
		area +=
			lonA * DEG * Math.sin( latB * DEG ) - lonB * DEG * Math.sin( latA * DEG );
	}

	return Math.abs( area / 2 );
};

const getRingBox = ( ring ) =>
	ring.reduce(
		( box, [ longitude, latitude ] ) => {
			const [ x, y ] = projectMercator( longitude, latitude );
			return {
				left: Math.min( box.left, x ),
				right: Math.max( box.right, x ),
				top: Math.min( box.top, y ),
				bottom: Math.max( box.bottom, y ),
			};
		},
		{ left: Infinity, right: -Infinity, top: Infinity, bottom: -Infinity }
	);

const mergeBoxes = ( first, second ) => ( {
	left: Math.min( first.left, second.left ),
	right: Math.max( first.right, second.right ),
	top: Math.min( first.top, second.top ),
	bottom: Math.max( first.bottom, second.bottom ),
} );

/**
 * Frame of the main part of a country: France without Guiana, the United States without Alaska,
 * Indonesia with all its large islands.
 *
 * @param {Object} feature GeoJSON feature.
 * @return {{left: number, right: number, top: number, bottom: number}|null} Mercator frame.
 */
export const getCountryFrame = ( feature ) => {
	const parts = getPolygons( feature )
		.filter( ( polygon ) => polygon?.[ 0 ]?.length > 2 )
		.map( ( polygon ) => ( {
			area: getRingArea( polygon[ 0 ] ),
			box: getRingBox( polygon[ 0 ] ),
		} ) )
		.sort( ( first, second ) => second.area - first.area );
	if ( parts.length === 0 ) {
		return null;
	}

	const total = parts.reduce( ( sum, part ) => sum + part.area, 0 );
	let covered = 0;
	let frame = null;

	parts.forEach( ( part ) => {
		if ( ! frame || covered < total * MAIN_AREA_SHARE ) {
			frame = frame ? mergeBoxes( frame, part.box ) : part.box;
			covered += part.area;
			return;
		}

		const wider = mergeBoxes( frame, part.box );
		if (
			wider.right - wider.left <= ( frame.right - frame.left ) * NEARBY_GROWTH &&
			wider.bottom - wider.top <= ( frame.bottom - frame.top ) * NEARBY_GROWTH
		) {
			frame = wider;
		}
	} );

	return frame;
};

/**
 * View that shows a country in the middle of the map, under the figures drawn over its top.
 *
 * @param {Object} feature           GeoJSON feature.
 * @param {Object} options           Map size.
 * @param {number} options.width     Map width.
 * @param {number} options.height    Map height.
 * @param {number} options.baseScale Projection scale of the whole-world view.
 * @param {number} options.topInset  Height kept free at the top of the map.
 * @return {{scale: number, translateX: number, translateY: number}|null} View, or null without a shape.
 */
export const getCountryFocusViewport = (
	feature,
	{ width, height, baseScale, topInset = 0 }
) => {
	const frame = getCountryFrame( feature );
	if ( ! frame || ! ( baseScale > 0 ) ) {
		return null;
	}

	const usableHeight = Math.max( 1, height - topInset );
	const scale = Math.max(
		1,
		Math.min(
			COUNTRY_FOCUS_MAX_SCALE,
			( width * FOCUS_FILL_RATIO ) /
				Math.max( ( frame.right - frame.left ) * baseScale, 1e-6 ),
			( usableHeight * FOCUS_FILL_RATIO ) /
				Math.max( ( frame.bottom - frame.top ) * baseScale, 1e-6 )
		)
	);

	return {
		scale,
		translateX: ( -( frame.left + frame.right ) / 2 ) * baseScale * scale,
		translateY:
			( -( frame.top + frame.bottom ) / 2 ) * baseScale * scale + topInset / 2,
	};
};

const isInRing = ( ring, longitude, latitude ) => {
	let isInside = false;
	for (
		let index = 0, previous = ring.length - 1;
		index < ring.length;
		previous = index++
	) {
		const [ lonA, latA ] = ring[ index ];
		const [ lonB, latB ] = ring[ previous ];
		if (
			latA > latitude !== latB > latitude &&
			longitude < ( ( lonB - lonA ) * ( latitude - latA ) ) / ( latB - latA ) + lonA
		) {
			isInside = ! isInside;
		}
	}

	return isInside;
};

/**
 * Country at a coordinate. The map captures the pointer to follow a drag, so the browser never tells
 * which shape was clicked.
 *
 * @param {Object[]} features  GeoJSON features.
 * @param {number}   longitude Longitude in degrees.
 * @param {number}   latitude  Latitude in degrees.
 * @return {Object|null} Feature, or null at sea.
 */
export const findCountryAt = ( features, longitude, latitude ) =>
	features.find( ( feature ) =>
		getPolygons( feature ).some(
			( [ outline, ...holes ] ) =>
				Array.isArray( outline ) &&
				isInRing( outline, longitude, latitude ) &&
				! holes.some( ( hole ) => isInRing( hole, longitude, latitude ) )
		)
	) || null;
