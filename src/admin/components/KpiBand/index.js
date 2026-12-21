import { __ } from '@wordpress/i18n';
import { Card } from '@wordpress/components';

import HelpTip from '../HelpTip';
import RollingNumber from '../RollingNumber';
import FeatureIcon from '../icons/FeatureIcon';

const getHelpId = ( key ) => `bbpa-kpi-card-help-${ key }`;

/**
 * Indicators of a period in one band: a single card, one column per indicator.
 *
 * The frame and the labels are there from the start; the numbers roll to their value when the
 * period is loaded, and to the next one when it changes. A column with an address links to its
 * report.
 *
 * @param {Object}      props            Component props.
 * @param {Object[]}    props.indicators Columns.
 * @param {string}      props.indicators[].key    Identifier.
 * @param {string}      props.indicators[].label  Name of the indicator.
 * @param {string}      props.indicators[].help   Explanation shown by the help button (optional).
 * @param {string}      props.indicators[].href   Report of the indicator (optional).
 * @param {string|null} props.indicators[].value  Formatted value, null until it is known.
 * @param {Object|null} props.indicators[].change { label, status, icon } against the previous period.
 * @param {boolean}     props.isLoading  Whether newer values are on their way.
 */
const KpiBand = ( { indicators, isLoading } ) => {
	const hasValues = indicators.some( ( indicator ) => indicator.value !== null );

	return (
		<Card className="bbpa-kpi-band" aria-busy={ isLoading }>
			<ul
				className={ `bbpa-kpi-band__list bbpa-refreshing${
					isLoading && hasValues ? ' is-refreshing' : ''
				}` }
				style={ { '--bbpa-kpi-count': indicators.length } }
			>
				{ indicators.map( ( { key, label, help, href, value, change }, index ) => (
					<li key={ key } className="bbpa-kpi-band__item">
						<div className="bbpa-kpi-band__label">
							{ href ? (
								<a
									className="bbpa-kpi-band__link"
									href={ href }
									aria-label={ label }
									aria-describedby={ help ? getHelpId( key ) : undefined }
								>
									{ label }
								</a>
							) : (
								<span>{ label }</span>
							) }
							{ help ? (
								<>
									<HelpTip label={ label }>{ help }</HelpTip>
									<span id={ getHelpId( key ) } className="screen-reader-text">
										{ help }
									</span>
								</>
							) : null }
							{ href ? (
								<FeatureIcon
									name="arrowRight"
									className="bbpa-kpi-band__arrow"
									size={ 16 }
								/>
							) : null }
						</div>
						<div className="bbpa-kpi-band__values">
							{ value !== null ? (
								<RollingNumber className="bbpa-kpi-band__value" value={ value } />
							) : (
								<span
									className="bbpa-kpi-band__value bbpa-kpi-band__value--loading"
									aria-hidden="true"
								/>
							) }
							{ change ? (
								<span
									key={ change.label }
									className={ `bbpa-kpi-band__change bbpa-kpi-band__change--${ change.status } bbpa-rise` }
									style={ { '--bbpa-order': index + 4 } }
								>
									{ change.icon ? (
										<FeatureIcon name={ change.icon } size={ 14 } />
									) : null }
									<span>{ change.label }</span>
								</span>
							) : null }
						</div>
					</li>
				) ) }
			</ul>
			{ hasValues ? null : (
				<span className="screen-reader-text" role="status">
					{ __( 'Loading KPIs…', 'bimbeau-privacy-analytics' ) }
				</span>
			) }
		</Card>
	);
};

export default KpiBand;
