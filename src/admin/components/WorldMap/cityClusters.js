/*
 * City clusters of the Cities map: nearby cities merge into one bubble that shows their total
 * visitors; a click on a bubble flies the view onto its cities until they separate, and the cities
 * that are still together at the maximum zoom open as a fan (spider). Pure helpers, no React.
 */

// Two cities closer than this on screen, in pixels, share a bubble.
export const CITY_CLUSTER_RADIUS_PX = 44;
// Each click on a zoom button doubles or halves the scale.
export const VIEWPORT_ZOOM_FACTOR = 2;
// Wheel delta, in pixels, that doubles the scale.
export const WHEEL_DELTA_PER_DOUBLING = 360;
// Durations of the animation phases, in milliseconds.
export const CLUSTER_BURST_DURATION_MS = 340;
export const CLUSTER_GATHER_DURATION_MS = 280;
export const CITY_SPIDER_DURATION_MS = 280;
const FLY_MIN_DURATION_MS = 380;
const FLY_MAX_DURATION_MS = 1100;
// Share of the map kept around a group of cities when the view fits it.
const CLUSTER_FIT_PADDING_RATIO = 0.3;
// Above the zoom where a group splits, a little more zoom keeps the split cities apart.
const CLUSTER_SPLIT_MARGIN = 1.25;
const CLUSTER_SPLIT_SEARCH_STEP = 1.15;
export const CITY_LABEL_LIMIT = 14;

export const easeInOutCubic = ( progress ) =>
	progress < 0.5
		? 4 * progress * progress * progress
		: 1 - Math.pow( -2 * progress + 2, 3 ) / 2;

export const easeOutCubic = ( progress ) => 1 - Math.pow( 1 - progress, 3 );

const compareByHits = ( first, second ) =>
	second.hits - first.hits || String( first.id ).localeCompare( String( second.id ) );

/**
 * Greedy clustering anchored on the busiest city: each city, from the most visited, joins the first
 * bubble whose lead city is within the radius, or starts a bubble of its own. Distances are
 * `( x, y ) * factor`, so the same points give the clusters of another zoom level.
 *
 * @param {Array<{id: string, x: number, y: number, hits: number}>} points Points.
 * @param {number}                                                  factor Scale applied to the distances.
 * @param {number}                                                  radius Radius in pixels.
 * @return {Array<{lead: Object, members: Object[], hits: number}>} Clusters, busiest lead first.
 */
export const clusterPoints = ( points, factor = 1, radius = CITY_CLUSTER_RADIUS_PX ) => {
	const clusters = [];
	const sorted = [ ...points ].sort( compareByHits );
	const limit = radius / Math.max( factor, 1e-9 );
	const limitSquared = limit * limit;

	sorted.forEach( ( point ) => {
		const owner = clusters.find( ( cluster ) => {
			const dx = cluster.lead.x - point.x;
			const dy = cluster.lead.y - point.y;
			return dx * dx + dy * dy < limitSquared;
		} );

		if ( owner ) {
			owner.members.push( point );
			owner.hits += point.hits;
			return;
		}

		clusters.push( { lead: point, members: [ point ], hits: point.hits } );
	} );

	return clusters;
};

/**
 * Smallest scale, from `fromScale` up to `maxScale`, at which these cities stop forming one bubble.
 *
 * @param {Object[]} members   Points of the bubble, in unzoomed map coordinates.
 * @param {number}   fromScale Current scale.
 * @param {number}   maxScale  Maximum scale.
 * @param {number}   radius    Cluster radius in pixels.
 * @return {number|null} Scale, or null when they still share a bubble at the maximum zoom.
 */
export const findClusterSplitScale = (
	members,
	fromScale,
	maxScale,
	radius = CITY_CLUSTER_RADIUS_PX
) => {
	if ( members.length < 2 ) {
		return fromScale;
	}

	for (
		let scale = Math.max( fromScale, 1e-6 );
		scale <= maxScale * 1.0001;
		scale *= CLUSTER_SPLIT_SEARCH_STEP
	) {
		if ( clusterPoints( members, scale, radius ).length > 1 ) {
			return scale;
		}
	}

	return clusterPoints( members, maxScale, radius ).length > 1 ? maxScale : null;
};

/**
 * Where a click on a bubble takes the view: the scale that fits all its cities, and at least the one
 * where they separate. `spider` is true when they cannot separate any more: the bubble opens as a fan,
 * at once when the view is already there, or once the flight has arrived.
 *
 * @param {Object[]} members        Points of the bubble, in unzoomed map coordinates centred on the map.
 * @param {Object}   options        Map size and current zoom.
 * @param {number}   options.width  Map width.
 * @param {number}   options.height Map height.
 * @param {number}   options.scale  Current scale.
 * @param {number}   options.min    Minimum scale.
 * @param {number}   options.max    Maximum scale.
 * @param {number}   options.radius Cluster radius in pixels.
 * @return {{scale: number, centerX: number, centerY: number, spider: boolean, immediate: boolean}} Target.
 */
export const getClusterFocusTarget = (
	members,
	{ width, height, scale, min = 1, max, radius = CITY_CLUSTER_RADIUS_PX }
) => {
	const xs = members.map( ( member ) => member.x );
	const ys = members.map( ( member ) => member.y );
	const minX = Math.min( ...xs );
	const maxX = Math.max( ...xs );
	const minY = Math.min( ...ys );
	const maxY = Math.max( ...ys );
	const usableWidth = Math.max( 1, width * ( 1 - CLUSTER_FIT_PADDING_RATIO ) );
	const usableHeight = Math.max( 1, height * ( 1 - CLUSTER_FIT_PADDING_RATIO ) );
	const fitScale = Math.min(
		usableWidth / Math.max( maxX - minX, 1e-6 ),
		usableHeight / Math.max( maxY - minY, 1e-6 )
	);
	const splitScale = findClusterSplitScale( members, scale, max, radius );
	const wanted =
		splitScale === null ? max : Math.max( splitScale * CLUSTER_SPLIT_MARGIN, Math.min( fitScale, max ) );
	const target = Math.min( max, Math.max( min, wanted ) );
	const immediate = target <= scale * 1.01;

	return {
		scale: immediate ? scale : target,
		centerX: ( minX + maxX ) / 2,
		centerY: ( minY + maxY ) / 2,
		spider: splitScale === null || immediate,
		immediate,
	};
};

/**
 * Offsets of the cities of a fan, around the point of the bubble: a ring up to 8 cities, a spiral
 * beyond, so that every city keeps room for its name.
 *
 * @param {number} count Number of cities.
 * @return {Array<{x: number, y: number}>} Offsets in pixels.
 */
export const getSpiderOffsets = ( count ) => {
	if ( count <= 0 ) {
		return [];
	}

	if ( count <= 8 ) {
		const ringRadius = 40 + count * 4;
		const start = count === 2 ? 0 : -Math.PI / 2;

		return Array.from( { length: count }, ( _, index ) => {
			const angle = start + ( index * 2 * Math.PI ) / count;
			return { x: Math.cos( angle ) * ringRadius, y: Math.sin( angle ) * ringRadius };
		} );
	}

	return Array.from( { length: count }, ( _, index ) => {
		const angle = index * 0.95;
		const spiralRadius = 30 + index * 6.5;
		return { x: Math.cos( angle ) * spiralRadius, y: Math.sin( angle ) * spiralRadius };
	} );
};

/**
 * Smooth pan and zoom between two views (van Wijk and Nuij, the path of d3.interpolateZoom): a far
 * trip zooms out a little on the way, and the target stays on screen. A view is
 * `[ centerX, centerY, visibleWidth ]` in unzoomed map coordinates.
 *
 * @param {number[]} from Start view.
 * @param {number[]} to   End view.
 * @return {Function} `t => view` for t from 0 to 1, with `pathLength` the path length.
 */
export const createZoomPath = ( from, to ) => {
	const rho = Math.SQRT2;
	const rho2 = 2;
	const rho4 = 4;
	const [ ux0, uy0, w0 ] = from;
	const [ ux1, uy1, w1 ] = to;
	const dx = ux1 - ux0;
	const dy = uy1 - uy0;
	const d2 = dx * dx + dy * dy;
	let interpolate;
	let length;

	if ( d2 < 1e-12 ) {
		length = Math.log( w1 / w0 ) / rho;
		interpolate = ( t ) => [ ux0 + t * dx, uy0 + t * dy, w0 * Math.exp( rho * t * length ) ];
	} else {
		const d1 = Math.sqrt( d2 );
		const b0 = ( w1 * w1 - w0 * w0 + rho4 * d2 ) / ( 2 * w0 * rho2 * d1 );
		const b1 = ( w1 * w1 - w0 * w0 - rho4 * d2 ) / ( 2 * w1 * rho2 * d1 );
		const r0 = Math.log( Math.sqrt( b0 * b0 + 1 ) - b0 );
		const r1 = Math.log( Math.sqrt( b1 * b1 + 1 ) - b1 );
		length = ( r1 - r0 ) / rho;
		interpolate = ( t ) => {
			const s = t * length;
			const coshr0 = Math.cosh( r0 );
			const u = ( w0 / ( rho2 * d1 ) ) * ( coshr0 * Math.tanh( rho * s + r0 ) - Math.sinh( r0 ) );
			return [ ux0 + u * dx, uy0 + u * dy, ( w0 * coshr0 ) / Math.cosh( rho * s + r0 ) ];
		};
	}

	interpolate.pathLength = Math.abs( length );
	return interpolate;
};

/**
 * Duration of a flight: short for a small step, longer for a long trip, never more than about a second.
 *
 * @param {number} pathLength Length returned by createZoomPath.
 * @return {number} Milliseconds.
 */
export const getFlyDuration = ( pathLength ) =>
	Math.max(
		FLY_MIN_DURATION_MS,
		Math.min( FLY_MAX_DURATION_MS, 260 + ( Number( pathLength ) || 0 ) * 380 )
	);

/**
 * Radius of a bubble: from 13 to 26 pixels with the square root of its share of the visitors.
 *
 * @param {number} hits      Visitors of the bubble.
 * @param {number} totalHits Visitors of the map.
 * @return {number} Radius in pixels.
 */
export const getClusterRadius = ( hits, totalHits ) =>
	13 + 13 * Math.sqrt( Math.min( 1, Math.max( 0, hits ) / Math.max( 1, totalHits ) ) );

/**
 * Radius of a single city: from 4 to 8 pixels with its visitors, the busiest city being the largest.
 *
 * @param {number} hits    Visitors of the city.
 * @param {number} maxHits Visitors of the busiest city.
 * @return {number} Radius in pixels.
 */
export const getSingleCityRadius = ( hits, maxHits ) =>
	4 + 4 * Math.sqrt( Math.min( 1, Math.max( 0, hits ) / Math.max( 1, maxHits ) ) );

const rectanglesOverlap = ( first, second ) =>
	first.left < second.right &&
	first.right > second.left &&
	first.top < second.bottom &&
	first.bottom > second.top;

/**
 * Names next to single cities, busiest first, on the right of the point or else on its left, skipping
 * any name that would cover another name, a point, a bubble or an overlay of the map.
 *
 * @param {Array<{id: string, x: number, y: number, radius: number, text: string}>} candidates Cities.
 * @param {Object}                                                                     options    Room.
 * @param {Object[]}                                                                   options.obstacles Rectangles to keep clear.
 * @param {number}                                                                     options.width     Map width.
 * @param {number}                                                                     options.height    Map height.
 * @param {number}                                                                     options.limit     Maximum names.
 * @return {Array<{id: string, x: number, y: number, anchor: string, text: string}>} Placed names.
 */
export const placeCityLabels = (
	candidates,
	{ obstacles = [], width, height, limit = CITY_LABEL_LIMIT }
) => {
	const placed = [];
	const taken = [ ...obstacles ];

	candidates.forEach( ( candidate ) => {
		if ( placed.length >= limit ) {
			return;
		}

		const textWidth = Math.min( 160, 6.4 * String( candidate.text ).length + 4 );
		const gap = candidate.radius + 4;
		const options = [
			{ anchor: 'start', left: candidate.x + gap, right: candidate.x + gap + textWidth },
			{ anchor: 'end', left: candidate.x - gap - textWidth, right: candidate.x - gap },
		];

		const choice = options.find( ( option ) => {
			const box = {
				left: option.left,
				right: option.right,
				top: candidate.y - 8,
				bottom: candidate.y + 8,
			};
			return (
				box.left >= 2 &&
				box.right <= width - 2 &&
				box.top >= 2 &&
				box.bottom <= height - 2 &&
				! taken.some( ( obstacle ) => rectanglesOverlap( box, obstacle ) )
			);
		} );

		if ( ! choice ) {
			return;
		}

		taken.push( { left: choice.left, right: choice.right, top: candidate.y - 8, bottom: candidate.y + 8 } );
		placed.push( {
			id: candidate.id,
			x: choice.anchor === 'start' ? choice.left : choice.right,
			y: candidate.y + 4,
			anchor: choice.anchor,
			text: candidate.text,
		} );
	} );

	return placed;
};

/**
 * Whether the visitor asked for less motion; animations then jump to their end.
 *
 * @return {boolean} True when motion should be reduced, or when the browser cannot tell.
 */
export const prefersReducedMotion = () => {
	if ( typeof window === 'undefined' || typeof window.matchMedia !== 'function' ) {
		return true;
	}

	try {
		return window.matchMedia( '(prefers-reduced-motion: reduce)' ).matches;
	} catch ( error ) {
		return true;
	}
};
