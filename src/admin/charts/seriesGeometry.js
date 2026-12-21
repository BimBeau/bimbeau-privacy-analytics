import { buildSmoothPath, resolveYTickStep } from './lineChart';

export const SERIES_CHART_HEIGHT = 240;
export const SERIES_CHART_MARGIN = { top: 22, right: 16, bottom: 28, left: 40 };

/**
 * Vertical axis of a chart: its highest value, rounded, and its ticks from top to bottom.
 *
 * @param {number} maxValue Highest value drawn.
 * @return {{max: number, ticks: Array<number>}} Axis.
 */
export const buildYAxis = ( maxValue ) => {
	const step = resolveYTickStep( maxValue );
	const intervals = maxValue > 0 ? Math.ceil( maxValue / step ) : 2;

	return {
		max: step * intervals,
		ticks: Array.from(
			{ length: intervals + 1 },
			( _, index ) => step * ( intervals - index )
		),
	};
};

/**
 * Stretch or shrink a series to another number of points, keeping its shape. A curve of 30 days
 * can then turn into a curve of 7 days point by point.
 *
 * @param {Array<number>} values Values.
 * @param {number}        length Number of points wanted.
 * @return {Array<number>} Resampled values.
 */
export const resampleValues = ( values, length ) => {
	if ( length <= 0 ) {
		return [];
	}
	if ( values.length === 0 ) {
		return Array( length ).fill( 0 );
	}
	if ( values.length === length ) {
		return values;
	}

	const ratio =
		length > 1 ? ( values.length - 1 ) / ( length - 1 ) : 0;

	return Array.from( { length }, ( _, index ) => {
		const position = index * ratio;
		const before = Math.floor( position );
		const after = Math.min( values.length - 1, before + 1 );

		return (
			values[ before ] +
			( values[ after ] - values[ before ] ) * ( position - before )
		);
	} );
};

const mix = ( from, to, progress ) => from + ( to - from ) * progress;

/**
 * State between two states of a chart.
 *
 * @param {{series: Object<string, Array<number>>, max: number}} from     Previous state.
 * @param {{series: Object<string, Array<number>>, max: number}} to       Next state.
 * @param {number}                                               progress From 0 to 1.
 * @return {{series: Object<string, Array<number>>, max: number}} Intermediate state.
 */
export const mixChartStates = ( from, to, progress ) => {
	if ( progress >= 1 ) {
		return to;
	}

	return {
		max: mix( from.max, to.max, progress ),
		series: Object.fromEntries(
			Object.entries( to.series ).map( ( [ key, values ] ) => {
				const start = resampleValues(
					from.series[ key ] || [],
					values.length
				);

				return [
					key,
					values.map( ( value, index ) =>
						mix( start[ index ], value, progress )
					),
				];
			} )
		),
	};
};

/**
 * Horizontal position of each point.
 *
 * @param {number} length Number of points.
 * @param {number} width  Chart width.
 * @return {Array<number>} Positions.
 */
export const getXPositions = ( length, width ) => {
	const { left, right } = SERIES_CHART_MARGIN;
	const inner = Math.max( 1, width - left - right );

	return Array.from( { length }, ( _, index ) =>
		length > 1
			? left + ( inner * index ) / ( length - 1 )
			: left + inner / 2
	);
};

/**
 * Vertical position of a value.
 *
 * @param {number} value  Value.
 * @param {number} max    Highest value of the axis.
 * @param {number} height Chart height.
 * @return {number} Position.
 */
export const getY = ( value, max, height = SERIES_CHART_HEIGHT ) => {
	const { top, bottom } = SERIES_CHART_MARGIN;
	const inner = height - top - bottom;

	return top + inner - ( max > 0 ? ( value / max ) * inner : 0 );
};

/**
 * Line and area of a series.
 *
 * @param {Array<number>} values Values.
 * @param {number}        max    Highest value of the axis.
 * @param {number}        width  Chart width.
 * @param {number}        height Chart height.
 * @return {{line: string, area: string}} SVG paths.
 */
export const buildSeriesPaths = (
	values,
	max,
	width,
	height = SERIES_CHART_HEIGHT
) => {
	const baseline = height - SERIES_CHART_MARGIN.bottom;
	const xPositions = getXPositions( values.length, width );
	const points = values.map( ( value, index ) => ( {
		x: xPositions[ index ],
		y: getY( value, max, height ),
	} ) );
	const line = buildSmoothPath( points, 0.2, {
		minY: SERIES_CHART_MARGIN.top,
		maxY: baseline,
	} );

	return {
		line,
		area: points.length
			? `${ line } L ${ points[ points.length - 1 ].x } ${ baseline } L ${ points[ 0 ].x } ${ baseline } Z`
			: '',
	};
};

/**
 * Points worth naming on the curve: the highest one, then another peak if it stands well apart and
 * is nearly as high.
 *
 * @param {Array<number>} values Values.
 * @return {Array<number>} Indexes, highest first.
 */
export const getPeakIndexes = ( values ) => {
	if ( values.length < 3 ) {
		return [];
	}

	const highest = values.indexOf( Math.max( ...values ) );
	if ( values[ highest ] <= 0 ) {
		return [];
	}

	const minimumGap = Math.max( 2, Math.round( values.length * 0.18 ) );
	let second = -1;
	values.forEach( ( value, index ) => {
		const isLocalPeak =
			value >= ( values[ index - 1 ] ?? 0 ) &&
			value >= ( values[ index + 1 ] ?? 0 );

		if (
			isLocalPeak &&
			Math.abs( index - highest ) >= minimumGap &&
			value >= values[ highest ] * 0.7 &&
			( second === -1 || value > values[ second ] )
		) {
			second = index;
		}
	} );

	return second === -1 ? [ highest ] : [ highest, second ];
};

/**
 * Indexes of the dates written under the chart: every n points, then the last one.
 *
 * @param {number} length Number of points.
 * @param {number} count  Highest number of labels.
 * @return {Array<number>} Indexes.
 */
export const getLabelIndexes = ( length, count ) => {
	const last = length - 1;
	if ( last <= 0 || count <= 1 ) {
		return length > 0 ? [ 0 ] : [];
	}

	const step = Math.ceil( last / ( count - 1 ) );
	const indexes = [];
	for ( let index = 0; index < last; index += step ) {
		indexes.push( index );
	}
	// The last date takes the place of a neighbour that would touch it.
	if ( indexes.length > 1 && last - indexes[ indexes.length - 1 ] < step * 0.6 ) {
		indexes.pop();
	}

	return [ ...indexes, last ];
};
