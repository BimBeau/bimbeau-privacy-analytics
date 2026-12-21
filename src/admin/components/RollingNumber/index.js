import { useEffect, useState } from '@wordpress/element';

import { prefersReducedMotion } from '../../lib/motion';

const DIGIT = /^\d$/;

/**
 * Number whose digits roll to their new value, like a counter.
 *
 * Each digit is a strip of the ten figures drawn by the stylesheet and moved by a CSS transition,
 * so a change that comes while the digits still move simply continues from where they are. The
 * formatted value stays in the page as plain text for screen readers, search and copy.
 *
 * @param {Object} props           Component props.
 * @param {string} props.value     Formatted value ("4,029", "1:44", "2.2").
 * @param {string} props.className Additional CSS class.
 */
const RollingNumber = ( { value, className = '' } ) => {
	const text = String( value ?? '' );
	const [ isStill ] = useState( prefersReducedMotion );
	const [ isMounted, setIsMounted ] = useState( false );

	useEffect( () => {
		if ( isStill ) {
			return undefined;
		}

		// The strips are drawn once on zero, then roll.
		const frame = window.requestAnimationFrame( () =>
			setIsMounted( true )
		);

		return () => window.cancelAnimationFrame( frame );
	}, [ isStill ] );

	const classes = [ 'bbpa-rolling-number', className ]
		.filter( Boolean )
		.join( ' ' );

	// Digits are drawn one by one: a right-to-left page would line them up in the reverse order.
	if ( isStill ) {
		return (
			<span className={ classes } dir="ltr">
				{ text }
			</span>
		);
	}

	const characters = Array.from( text );

	return (
		<span className={ classes } dir="ltr">
			<span className="bbpa-rolling-number__text">{ text }</span>
			<span className="bbpa-rolling-number__digits" aria-hidden="true">
				{ characters.map( ( character, index ) => {
					// Keys count from the right: units stay units when the number gets longer.
					const position = characters.length - index;

					if ( ! DIGIT.test( character ) ) {
						return (
							<span
								key={ `${ position }-${ character }` }
								className="bbpa-rolling-number__sign"
								data-sign={ character }
							/>
						);
					}

					return (
						<span
							key={ position }
							className="bbpa-rolling-number__digit"
							style={ {
								'--bbpa-digit': isMounted ? character : 0,
								'--bbpa-order': index,
							} }
						/>
					);
				} ) }
			</span>
		</span>
	);
};

export default RollingNumber;
