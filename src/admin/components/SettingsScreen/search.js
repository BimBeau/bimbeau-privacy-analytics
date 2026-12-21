import { findMatch, foldText } from '../../lib/textMatch';

const getWords = ( query ) =>
	foldText( query ).split( /\s+/ ).filter( Boolean );

/**
 * Settings that contain every word of a search, in their label first.
 *
 * Case and accents do not count.
 *
 * @param {string} query    Search.
 * @param {Array}  settings Entries of getSettingsIndex().
 * @param {Array}  sections Entries of getSettingsSections().
 * @return {Array} Matching settings with the title of their section.
 */
export const searchSettings = ( query, settings, sections ) => {
	const words = getWords( query );
	if ( words.length === 0 ) {
		return [];
	}

	const titles = new Map(
		sections.map( ( { name, title } ) => [ name, title ] )
	);

	return settings
		.map( ( setting ) => {
			const text = foldText(
				[
					setting.label,
					setting.help,
					...( setting.keywords || [] ),
					titles.get( setting.section ),
				]
					.filter( Boolean )
					.join( ' ' )
			);
			if ( ! words.every( ( word ) => text.includes( word ) ) ) {
				return null;
			}

			const label = foldText( setting.label );

			return {
				...setting,
				sectionTitle: titles.get( setting.section ) || '',
				rank: words.filter( ( word ) => ! label.includes( word ) )
					.length,
			};
		} )
		.filter( Boolean )
		.sort( ( a, b ) => a.rank - b.rank );
};

/**
 * Cut a text around the words of a search.
 *
 * @param {string} text  Displayed text.
 * @param {string} query Search.
 * @return {Array<{text: string, isMatch: boolean}>} Parts, in order.
 */
export const splitMatches = ( text, query ) => {
	const ranges = getWords( query )
		.map( ( word ) => findMatch( text, word ) )
		.filter( Boolean )
		.sort( ( a, b ) => a[ 0 ] - b[ 0 ] );
	const parts = [];
	let position = 0;

	ranges.forEach( ( [ start, end ] ) => {
		// Two words can share letters: the second one starts where the first one stops.
		const from = Math.max( start, position );
		if ( end <= from ) {
			return;
		}
		if ( from > position ) {
			parts.push( {
				text: text.slice( position, from ),
				isMatch: false,
			} );
		}
		parts.push( { text: text.slice( from, end ), isMatch: true } );
		position = end;
	} );
	if ( position < text.length ) {
		parts.push( { text: text.slice( position ), isMatch: false } );
	}

	return parts;
};
