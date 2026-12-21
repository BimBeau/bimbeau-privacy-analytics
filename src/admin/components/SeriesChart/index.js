import {
	memo,
	useCallback,
	useId,
	useLayoutEffect,
	useMemo,
	useRef,
	useState,
} from '@wordpress/element';

import {
	buildSeriesPaths,
	buildYAxis,
	getLabelIndexes,
	getPeakIndexes,
	getXPositions,
	getY,
	mixChartStates,
	SERIES_CHART_HEIGHT,
	SERIES_CHART_MARGIN,
} from '../../charts/seriesGeometry';
import { tween } from '../../lib/motion';
import ChartFrame from '../ChartFrame';

const DEFAULT_WIDTH = 640;
// Shortest gesture read as "select these days" instead of a click.
const MIN_SELECTED_POINTS = 2;
const TOOLTIP_GAP = 14;

/**
 * Invisible points that carry the values for the keyboard and screen readers: one stop in the tab
 * order, then the arrow keys move along the curve.
 */
const ReadablePoints = memo(
	( { xPositions, values, max, height, getSummary, onActivate, onLeave } ) => {
		const groupRef = useRef( null );
		const lastIndex = values.length - 1;
		const onKeyDown = ( event, index ) => {
			const next = {
				ArrowLeft: index - 1,
				ArrowRight: index + 1,
				Home: 0,
				End: lastIndex,
			}[ event.key ];

			if ( next === undefined ) {
				return;
			}

			event.preventDefault();
			groupRef.current?.children[
				Math.min( lastIndex, Math.max( 0, next ) )
			]?.focus();
		};

		return (
			<g ref={ groupRef }>
				{ values.map( ( value, index ) => (
					<circle
						key={ index }
						cx={ xPositions[ index ] }
						cy={ getY( value, max, height ) }
						r="4"
						className="bbpa-timeseries__point"
						tabIndex={ index === lastIndex ? 0 : -1 }
						role="img"
						aria-label={ getSummary( index ) }
						onMouseEnter={ () => onActivate( index ) }
						onFocus={ () => onActivate( index ) }
						onBlur={ onLeave }
						onKeyDown={ ( event ) => onKeyDown( event, index ) }
					/>
				) ) }
			</g>
		);
	}
);

/**
 * Line chart that keeps its frame: axes and grid are drawn first, the curves are traced when their
 * values arrive, and turn into the next ones when the period changes.
 *
 * @param {Object}        props                    Component props.
 * @param {string}        props.ariaLabel          Accessible name.
 * @param {Array<Object>} props.series             Series in drawing order: `key`, `values`, `isVisible`,
 *                                                 `className`, `isMain` (carries the area and the peaks).
 * @param {Array<string>} props.labels             Label of each point.
 * @param {boolean}       props.isWaiting          Whether no value has arrived yet: only the frame shows.
 * @param {Function}      props.formatLabel        Formats a label for the horizontal axis.
 * @param {Function}      props.formatValue        Formats a value for the vertical axis and the peaks.
 * @param {Function}      props.getSummary         Sentence read for a point, by index.
 * @param {Function}      props.renderTooltip      Content of the bubble, by index.
 * @param {Function|null} props.renderSelection    Content of the label of the selected days ({ from, to }).
 * @param {Function|null} props.onSelect           Called with ({ from, to }) when days were selected by dragging.
 */
const SeriesChart = ( {
	ariaLabel,
	series,
	labels,
	isWaiting = false,
	formatLabel,
	formatValue,
	getSummary,
	renderTooltip,
	renderSelection = null,
	onSelect = null,
} ) => {
	const gradientId = `bbpa-series-area-${ useId().replace( /:/g, '' ) }`;
	const [ { width, height }, setSize ] = useState( {
		width: DEFAULT_WIDTH,
		height: SERIES_CHART_HEIGHT,
	} );
	const [ activeIndex, setActiveIndex ] = useState( null );
	const [ selection, setSelection ] = useState( null );
	const pathRefs = useRef( {} );
	const drawnState = useRef( null );
	const drawnSize = useRef( `${ width }x${ height }` );
	const stopTween = useRef( null );
	const dragStart = useRef( null );
	const tooltipRef = useRef( null );

	const visibleSeries = series.filter( ( item ) => item.isVisible );
	const mainSeries =
		visibleSeries.find( ( item ) => item.isMain ) || visibleSeries[ 0 ];
	const highest = Math.max(
		0,
		...visibleSeries.flatMap( ( item ) => item.values )
	);
	const axis = useMemo( () => buildYAxis( highest ), [ highest ] );
	const state = useMemo(
		() => ( {
			max: axis.max,
			series: Object.fromEntries(
				series.map( ( { key, values } ) => [ key, values ] )
			),
		} ),
		[ axis.max, series ]
	);
	const pointCount = labels.length;
	const xPositions = useMemo(
		() => getXPositions( pointCount, width ),
		[ pointCount, width ]
	);
	const peaks = mainSeries ? getPeakIndexes( mainSeries.values ) : [];
	const labelIndexes = getLabelIndexes( pointCount, width < 480 ? 4 : 6 );
	const baseline = height - SERIES_CHART_MARGIN.bottom;
	const plotRight = width - SERIES_CHART_MARGIN.right;
	const isActive =
		activeIndex !== null && activeIndex < pointCount && ! selection;

	// React writes the final curves; between two states, the frames are written straight into the
	// paths so the chart does not render sixty times per second.
	useLayoutEffect( () => {
		if ( isWaiting ) {
			return undefined;
		}

		const previous = drawnState.current;
		const size = `${ width }x${ height }`;
		const isResize = drawnSize.current !== size;
		drawnSize.current = size;
		stopTween.current?.();

		if ( ! previous || isResize || previous === state ) {
			drawnState.current = state;
			return undefined;
		}

		const write = ( frame ) => {
			drawnState.current = frame;
			Object.entries( frame.series ).forEach( ( [ key, values ] ) => {
				const paths = buildSeriesPaths(
					values,
					frame.max,
					width,
					height
				);
				pathRefs.current[ key ]?.setAttribute( 'd', paths.line );
				pathRefs.current[ `${ key }-area` ]?.setAttribute(
					'd',
					paths.area
				);
			} );
		};

		write( mixChartStates( previous, state, 0 ) );
		stopTween.current = tween( ( progress ) =>
			write( mixChartStates( previous, state, progress ) )
		);

		return () => stopTween.current?.();
	}, [ height, isWaiting, state, width ] );

	const onResize = useCallback( ( size ) => {
		setSize( {
			width: Math.max( 160, Math.round( size.width ) ),
			height: Math.max( 160, Math.round( size.height ) ),
		} );
	}, [] );
	const activate = useCallback( ( index ) => setActiveIndex( index ), [] );
	const leave = useCallback( () => setActiveIndex( null ), [] );

	const getIndexAt = ( event ) => {
		const bounds = event.currentTarget.getBoundingClientRect();
		if ( ! bounds.width || pointCount === 0 ) {
			return null;
		}

		const x = ( ( event.clientX - bounds.left ) / bounds.width ) * width;
		const step =
			pointCount > 1 ? xPositions[ 1 ] - xPositions[ 0 ] : 1;

		return Math.min(
			pointCount - 1,
			Math.max( 0, Math.round( ( x - xPositions[ 0 ] ) / step ) )
		);
	};
	const onPointerMove = ( event ) => {
		const index = getIndexAt( event );
		if ( index === null ) {
			return;
		}

		if ( dragStart.current !== null ) {
			setSelection( {
				from: Math.min( dragStart.current, index ),
				to: Math.max( dragStart.current, index ),
			} );
			return;
		}

		setActiveIndex( index );
	};
	const onPointerDown = ( event ) => {
		if ( ! onSelect || event.button !== 0 || event.pointerType === 'touch' ) {
			return;
		}

		dragStart.current = getIndexAt( event );
		event.currentTarget.setPointerCapture?.( event.pointerId );
	};
	const endSelection = ( isCancelled ) => {
		const selected = selection;
		dragStart.current = null;
		setSelection( null );

		if (
			! isCancelled &&
			selected &&
			selected.to - selected.from + 1 >= MIN_SELECTED_POINTS
		) {
			setActiveIndex( null );
			onSelect?.( selected );
		}
	};

	// The bubble stands beside the point, on the side with more room, and never leaves the chart.
	useLayoutEffect( () => {
		const bubble = tooltipRef.current;
		if ( ! bubble ) {
			return;
		}

		const x = xPositions[ activeIndex ];
		const offset =
			x > width * 0.6
				? x - TOOLTIP_GAP - bubble.offsetWidth
				: x + TOOLTIP_GAP;
		const furthest = Math.max( 0, width - bubble.offsetWidth );

		bubble.style.transform = `translateX(${ Math.min(
			furthest,
			Math.max( 0, offset )
		) }px)`;
	} );

	return (
		<ChartFrame
			height={ SERIES_CHART_HEIGHT }
			ariaLabel={ ariaLabel }
			onResize={ onResize }
		>
			<div
				className={ `bbpa-timeseries__chart${
					onSelect ? ' is-selectable' : ''
				}${ selection ? ' is-selecting' : '' }` }
				onPointerLeave={ () =>
					dragStart.current === null && setActiveIndex( null )
				}
			>
				<svg
					viewBox={ `0 0 ${ width } ${ height }` }
					width="100%"
					height="100%"
					className="bbpa-timeseries__svg"
					role="group"
					aria-label={ ariaLabel }
					onPointerMove={ onPointerMove }
					onPointerDown={ onPointerDown }
					onPointerUp={ () => endSelection( false ) }
					onPointerCancel={ () => endSelection( true ) }
				>
					<defs>
						<linearGradient
							id={ gradientId }
							x1="0"
							y1="0"
							x2="0"
							y2="1"
						>
							<stop
								offset="0%"
								stopColor="var(--bbpa-timeseries-line-color)"
								stopOpacity="0.16"
							/>
							<stop
								offset="100%"
								stopColor="var(--bbpa-timeseries-line-color)"
								stopOpacity="0"
							/>
						</linearGradient>
					</defs>
					<rect
						width={ width }
						height={ height }
						className="bbpa-timeseries__bg"
					/>
					{ axis.ticks.map( ( tick ) => (
						<g
							key={ tick }
							className="bbpa-timeseries__tick"
							style={ {
								transform: `translateY(${ getY(
									tick,
									axis.max,
									height
								) }px)`,
							} }
						>
							<line
								x1={ SERIES_CHART_MARGIN.left }
								x2={ plotRight }
								className="bbpa-timeseries__grid-line"
							/>
							{ isWaiting ? null : (
								<text
									x={ SERIES_CHART_MARGIN.left - 8 }
									y="4"
									textAnchor="end"
									className="bbpa-timeseries__axis-label bbpa-timeseries__axis-label--y"
								>
									{ formatValue( tick ) }
								</text>
							) }
						</g>
					) ) }
					{ labelIndexes.map( ( index, position ) => (
						<text
							key={ labels[ index ] }
							x={ xPositions[ index ] }
							y={ height - 8 }
							textAnchor={
								position === labelIndexes.length - 1 &&
								position > 0
									? 'end'
									: 'middle'
							}
							className="bbpa-timeseries__axis-label"
						>
							{ formatLabel( labels[ index ] ) }
						</text>
					) ) }
					{ isActive ? (
						<line
							x1={ xPositions[ activeIndex ] }
							x2={ xPositions[ activeIndex ] }
							y1={ SERIES_CHART_MARGIN.top }
							y2={ baseline }
							className="bbpa-timeseries__hover-line"
						/>
					) : null }
					{ isWaiting
						? null
						: series.map( ( item ) => {
								const paths = buildSeriesPaths(
									item.values,
									axis.max,
									width,
									height
								);

								return (
									<g
										key={ item.key }
										className={ `bbpa-timeseries__series${
											item.isVisible ? '' : ' is-hidden'
										}` }
									>
										{ item.isMain ? (
											<path
												ref={ ( element ) => {
													pathRefs.current[
														`${ item.key }-area`
													] = element;
												} }
												d={ paths.area }
												className="bbpa-timeseries__area"
												fill={ `url(#${ gradientId })` }
											/>
										) : null }
										<path
											ref={ ( element ) => {
												pathRefs.current[ item.key ] =
													element;
											} }
											d={ paths.line }
											pathLength={
												item.isDashed ? undefined : 1
											}
											className={ `bbpa-timeseries__line ${ item.className }` }
										/>
									</g>
								);
						  } ) }
					{ mainSeries && ! isWaiting
						? peaks.map( ( index ) => (
								<text
									key={ `${ labels[ 0 ] }-${ labels.length }-${ labels[ index ] }-${ mainSeries.key }-${ mainSeries.values[ index ] }` }
									x={ Math.min(
										plotRight - 12,
										Math.max(
											SERIES_CHART_MARGIN.left + 12,
											xPositions[ index ]
										)
									) }
									y={
										getY(
											mainSeries.values[ index ],
											axis.max,
											height
										) - 8
									}
									textAnchor="middle"
									className="bbpa-timeseries__peak"
									aria-hidden="true"
								>
									{ formatValue(
										mainSeries.values[ index ]
									) }
								</text>
						  ) )
						: null }
					{ selection ? (
						<rect
							x={ xPositions[ selection.from ] }
							y={ SERIES_CHART_MARGIN.top }
							width={ Math.max(
								2,
								xPositions[ selection.to ] -
									xPositions[ selection.from ]
							) }
							height={ baseline - SERIES_CHART_MARGIN.top }
							className="bbpa-timeseries__selection"
						/>
					) : null }
					{ mainSeries && ! isWaiting ? (
						<ReadablePoints
							xPositions={ xPositions }
							values={ mainSeries.values }
							max={ axis.max }
							height={ height }
							getSummary={ getSummary }
							onActivate={ activate }
							onLeave={ leave }
						/>
					) : null }
					{ isActive
						? visibleSeries.map( ( item ) => (
								<circle
									key={ item.key }
									cx={ xPositions[ activeIndex ] }
									cy={ getY(
										item.values[ activeIndex ] ?? 0,
										axis.max,
										height
									) }
									r={ item.isDashed ? 3.5 : 4.5 }
									className={ `bbpa-timeseries__marker ${ item.className }` }
								/>
						  ) )
						: null }
				</svg>
				{ isActive ? (
					<div
						ref={ tooltipRef }
						className="bbpa-timeseries__tooltip"
						role="status"
					>
						{ renderTooltip( activeIndex ) }
					</div>
				) : null }
				{ selection && renderSelection ? (
					<div
						className="bbpa-timeseries__selection-label"
						style={ {
							left: `${ Math.min(
								width - 90,
								Math.max(
									90,
									( xPositions[ selection.from ] +
										xPositions[ selection.to ] ) /
										2
								)
							) }px`,
						} }
					>
						{ renderSelection( selection ) }
					</div>
				) : null }
			</div>
		</ChartFrame>
	);
};

export default SeriesChart;
