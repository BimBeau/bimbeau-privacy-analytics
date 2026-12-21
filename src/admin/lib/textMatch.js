/**
 * Case and accent insensitive form of a text ("etats" finds "États-Unis").
 *
 * @param {string} value Text.
 * @return {string} Text to compare.
 */
export const foldText = ( value ) =>
	String( value || '' )
		.normalize( 'NFD' )
		.replace( /[\u0300-\u036f]/g, '' )
		.toLowerCase();

/**
 * Where a search is found in a text, in the characters of the original text.
 *
 * @param {string} text  Displayed text.
 * @param {string} query Search.
 * @return {number[]|null} [ start, end ] or null.
 */
export const findMatch = ( text, query ) => {
	const needle = foldText( query ).trim();
	if ( ! needle ) {
		return null;
	}

	// Folding can change the length of a character: keep the original index of each folded one.
	const indexes = [];
	let folded = '';
	let offset = 0;
	Array.from( String( text || '' ) ).forEach( ( character ) => {
		const base = foldText( character );
		for ( let i = 0; i < base.length; i++ ) {
			indexes.push( offset );
		}
		folded += base;
		offset += character.length;
	} );
	indexes.push( offset );

	const start = folded.indexOf( needle );
	if ( start < 0 ) {
		return null;
	}

	return [ indexes[ start ], indexes[ start + needle.length ] ];
};
