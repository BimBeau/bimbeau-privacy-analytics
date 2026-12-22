import PricingIcon from './PricingIcon';

/**
 * Figure of the sample data, drawn like the indicators of the reports.
 *
 * @param {Object} props       Component props.
 * @param {string} props.label Name of the figure.
 * @param {string} props.value Formatted value.
 * @param {string} props.trend Formatted change, when there is one.
 * @param {string} props.icon  Icon name.
 */
export const SampleFigure = ( { label, value, trend = '', icon } ) => (
	<div className="bbpa-pricing-sample__figure">
		<div>
			<div className="bbpa-pricing-sample__label">{ label }</div>
			<div className="bbpa-pricing-sample__value">
				{ value }
				{ trend && (
					<span className="bbpa-pricing__badge">{ trend }</span>
				) }
			</div>
		</div>
		<PricingIcon name={ icon } size={ 20 } />
	</div>
);
