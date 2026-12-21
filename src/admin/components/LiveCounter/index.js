import { useEffect, useRef } from '@wordpress/element';
import { Button } from '@wordpress/components';
import { __, _n, sprintf } from '@wordpress/i18n';

import { formatNumber } from '../../lib/formatters';
import { animateElement, DURATION_MORPH, EASE_IN_OUT } from '../../lib/motion';
import RollingNumber from '../RollingNumber';

const STEP_SECONDS = 300;
// Width of a bar and its gap, in pixels: one step to the left when five minutes have passed.
const BAR_STEP = 8;

/**
 * Header button of the real-time report: visitors on the site now, and the page views of the last
 * thirty minutes in the background of the count.
 *
 * @param {Object}      props           Component props.
 * @param {string}      props.href      URL of the real-time report.
 * @param {Object|null} props.snapshot  Real-time snapshot, or null before the first answer.
 */
const LiveCounter = ( { href, snapshot } ) => {
	const visitors = Number( snapshot?.activeVisitors ?? 0 );
	const formattedVisitors = formatNumber( visitors );
	const pageViews = Array.isArray( snapshot?.recentPageViews )
		? snapshot.recentPageViews.map( ( value ) => Number( value ) || 0 )
		: [];
	const highest = Math.max( 1, ...pageViews );
	const lastStep = Math.floor(
		Number( snapshot?.generatedAt || 0 ) / STEP_SECONDS
	);
	const barsRef = useRef( null );
	const dotRef = useRef( null );
	const previousStep = useRef( lastStep );
	const previousVisitors = useRef( null );

	// The bars move one step to the left when a new one starts.
	useEffect( () => {
		const elapsed = lastStep - previousStep.current;
		previousStep.current = lastStep;

		if ( elapsed > 0 && elapsed < pageViews.length ) {
			animateElement(
				barsRef.current,
				[
					{ transform: `translateX(${ elapsed * BAR_STEP }px)` },
					{ transform: 'none' },
				],
				{ duration: DURATION_MORPH, easing: EASE_IN_OUT }
			);
		}
	}, [ lastStep, pageViews.length ] );

	// The dot answers when somebody arrives.
	useEffect( () => {
		if (
			snapshot &&
			previousVisitors.current !== null &&
			visitors > previousVisitors.current
		) {
			animateElement(
				dotRef.current,
				[
					{ transform: 'none' },
					{ transform: 'scale(1.7)' },
					{ transform: 'none' },
				],
				{ duration: DURATION_MORPH }
			);
		}
		if ( snapshot ) {
			previousVisitors.current = visitors;
		}
	}, [ snapshot, visitors ] );

	return (
		<Button
			className={ `bbpa-admin-app__realtime-button${
				visitors > 0 ? ' has-visitors' : ''
			}` }
			href={ href }
			aria-label={
				snapshot
					? sprintf(
							/* translators: %s: active real-time visitor count. */
							_n(
								'%s visitor right now',
								'%s visitors right now',
								visitors,
								'bimbeau-privacy-analytics'
							),
							formattedVisitors
					  )
					: __( 'Real-time visitors', 'bimbeau-privacy-analytics' )
			}
		>
			<span
				ref={ dotRef }
				className="bbpa-live-counter__dot"
				aria-hidden="true"
			/>
			<span className="bbpa-live-counter__count" aria-hidden="true">
				{ snapshot ? (
					<RollingNumber value={ formattedVisitors } />
				) : (
					'–'
				) }
			</span>
			<span className="bbpa-live-counter__hint" aria-hidden="true">
				{ __( 'right now', 'bimbeau-privacy-analytics' ) }
			</span>
			{ pageViews.length ? (
				<span className="bbpa-live-counter__bars" aria-hidden="true">
					<span ref={ barsRef }>
						{ pageViews.map( ( value, index ) => (
							<span
								key={
									lastStep - ( pageViews.length - 1 - index )
								}
								style={ {
									'--bbpa-share': value / highest,
								} }
							/>
						) ) }
					</span>
				</span>
			) : null }
		</Button>
	);
};

export default LiveCounter;
