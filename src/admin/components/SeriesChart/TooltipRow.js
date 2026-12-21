import {
	calculateChangePercent,
	formatNumber,
	formatTrendPercent,
} from '../../lib/formatters';

const getTone = ( change ) => {
	if ( change > 0 ) {
		return 'positive';
	}

	return change < 0 ? 'negative' : 'neutral';
};

/**
 * One line of the bubble of a chart: colour, name, value, change against the previous period.
 *
 * @param {Object}      props             Component props.
 * @param {string}      props.series      Curve: `current` or `secondary`.
 * @param {string}      props.label       Name of the metric.
 * @param {number}      props.value       Value.
 * @param {number|null} props.previous    Value of the previous period, or null to leave the change out.
 * @param {Function}    props.formatValue Writes the value.
 */
const TooltipRow = ( {
	series,
	label,
	value,
	previous = null,
	formatValue = formatNumber,
} ) => {
	const exactChange = calculateChangePercent( value, previous );
	const change =
		exactChange === null ? null : Math.round( exactChange * 10 ) / 10;

	return (
		<div className="bbpa-timeseries__tooltip-metric">
			<span
				className={ `bbpa-timeseries__swatch bbpa-timeseries__swatch--${ series }` }
				aria-hidden="true"
			/>
			<span>{ label }</span>
			<strong>{ formatValue( value ) }</strong>
			<span
				className={ `bbpa-timeseries__tooltip-change bbpa-timeseries__tooltip-change--${ getTone(
					change
				) }` }
			>
				{ change === null ? '' : formatTrendPercent( change ) }
			</span>
		</div>
	);
};

export default TooltipRow;
