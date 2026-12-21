import { __ } from '@wordpress/i18n';
import {
	LuBadgeCheck,
	LuCircleCheck,
	LuCookie,
	LuTriangleAlert,
} from 'react-icons/lu';

import {
	CMP_CHECK_ALERT_STATUSES,
	getVerdictCopy,
} from '../CmpCheckCard/verdict';

/**
 * Whether the site needs a consent banner with the settings on screen, and why.
 *
 * The answer follows the only setting that changes it: advanced stats. It repeats what the plugin
 * and its documentation already say, and never speaks for the rest of the site.
 *
 * @param {Object}   props                        Component props.
 * @param {boolean}  props.isAdvancedStatsEnabled Whether advanced stats are enabled on screen.
 * @param {string}   props.cmpCheckStatus         Last result of the CMP check, or an empty string.
 * @param {Function} props.onOpenCmpCheck         Shows the CMP check.
 */
const PrivacyAnswer = ( {
	isAdvancedStatsEnabled,
	cmpCheckStatus = '',
	onOpenCmpCheck,
} ) => {
	const Icon = isAdvancedStatsEnabled ? LuCookie : LuBadgeCheck;
	const hasProblem =
		isAdvancedStatsEnabled &&
		CMP_CHECK_ALERT_STATUSES.includes( cmpCheckStatus );

	return (
		<div
			className={ `bbpa-privacy-answer is-${
				isAdvancedStatsEnabled ? 'needed' : 'free'
			}` }
		>
			<span className="bbpa-privacy-answer__icon" aria-hidden="true">
				<Icon size={ 26 } />
			</span>
			<div className="bbpa-privacy-answer__body">
				{ /* The answer changes as soon as advanced stats are switched. */ }
				<div aria-live="polite">
					<h3
						key={ isAdvancedStatsEnabled ? 'needed' : 'free' }
						className="bbpa-privacy-answer__title"
					>
						{ isAdvancedStatsEnabled
							? __(
									'Advanced stats require consent: your site needs a consent banner (CMP).',
									'bimbeau-privacy-analytics'
							  )
							: __(
									'No consent banner is needed for these statistics: only essential stats run.',
									'bimbeau-privacy-analytics'
							  ) }
					</h3>
				</div>
				{ isAdvancedStatsEnabled && cmpCheckStatus === 'ok' ? (
					<p className="bbpa-privacy-answer__status">
						<LuCircleCheck size={ 16 } aria-hidden="true" />
						<span>
							{ getVerdictCopy( { status: 'ok' } ).title }
						</span>
					</p>
				) : null }
				{ hasProblem ? (
					<p className="bbpa-privacy-answer__status is-problem">
						<LuTriangleAlert size={ 16 } aria-hidden="true" />
						<span>
							{
								getVerdictCopy( { status: cmpCheckStatus } )
									.title
							}{ ' ' }
							<button
								type="button"
								className="bbpa-text-link"
								onClick={ onOpenCmpCheck }
							>
								{ __(
									'Open the CMP check',
									'bimbeau-privacy-analytics'
								) }
							</button>
						</span>
					</p>
				) : null }
				<p className="bbpa-privacy-answer__scope">
					{ __(
						'This is about BimBeau Privacy Analytics only, and is not legal advice: requirements also depend on your country and on the other tools of your site.',
						'bimbeau-privacy-analytics'
					) }
				</p>
			</div>
		</div>
	);
};

export default PrivacyAnswer;
