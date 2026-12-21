import { Button } from '@wordpress/components';
import { __ } from '@wordpress/i18n';

import { animateElement, DURATION } from '../../lib/motion';
import FeatureIcon from '../icons/FeatureIcon';

const PREVIOUS = 'previous';

/**
 * Legend of a chart: each curve can be hidden, except the last one that carries the figures.
 *
 * @param {Object}        props          Component props.
 * @param {Array<Object>} props.items    Curves: `key` (`current`, `secondary`, `previous`) and `label`.
 * @param {Array<string>} props.hidden   Keys of the hidden curves.
 * @param {Function}      props.onChange Called with the new hidden keys.
 */
const SeriesLegend = ( { items, hidden, onChange } ) => {
	const toggle = ( key, button ) => {
		if ( hidden.includes( key ) ) {
			onChange( hidden.filter( ( item ) => item !== key ) );
			return;
		}

		const isLastCurve =
			key !== PREVIOUS &&
			items.filter(
				( item ) => item.key !== PREVIOUS && ! hidden.includes( item.key )
			).length === 1;

		// The last curve stays: an empty chart would tell nothing. The button says no.
		if ( isLastCurve ) {
			animateElement(
				button,
				[
					{ transform: 'none' },
					{ transform: 'translateX(-4px)' },
					{ transform: 'translateX(4px)' },
					{ transform: 'none' },
				],
				{ duration: DURATION }
			);
			return;
		}

		onChange( [ ...hidden, key ] );
	};

	return (
		<div
			className="bbpa-timeseries__legend"
			role="group"
			aria-label={ __( 'Curves shown', 'bimbeau-privacy-analytics' ) }
		>
			{ items.map( ( { key, label } ) => (
				<Button
					key={ key }
					className={ `bbpa-timeseries__legend-toggle bbpa-timeseries__legend-toggle--${ key }` }
					size="small"
					aria-pressed={ ! hidden.includes( key ) }
					onClick={ ( event ) => toggle( key, event.currentTarget ) }
				>
					<span
						className={ `bbpa-timeseries__check bbpa-timeseries__swatch--${ key }` }
						aria-hidden="true"
					>
						<FeatureIcon name="check" size={ 12 } />
					</span>
					{ label }
				</Button>
			) ) }
		</div>
	);
};

export default SeriesLegend;
