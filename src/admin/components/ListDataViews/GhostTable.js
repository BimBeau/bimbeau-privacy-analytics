// Bar widths of the ghost rows, so that they look like labels and not like a ruled page.
const LABEL_WIDTHS = [ 46, 62, 38, 70, 52, 58, 42, 66, 50, 34 ];

/**
 * Width of a ghost bar, close to what the column will hold: the columns barely move once the rows
 * arrive.
 *
 * @param {Object} column Column: `{ id, label, align }`.
 * @param {number} index  Position of the column.
 * @param {number} row    Position of the row.
 * @return {string} CSS width.
 */
const getBarWidth = ( column, index, row ) => {
	if ( index === 0 ) {
		return `${ LABEL_WIDTHS[ row % LABEL_WIDTHS.length ] }%`;
	}

	// The share of the total has its own bar in front of the number.
	if ( column.id === 'share' ) {
		return '174px';
	}

	return column.align === 'end' ? '3.5em' : '8em';
};

/**
 * Shape of a list without its data: the real column titles and pale rows of the same height. It
 * holds the place of the rows while they load, and stays behind the message of an empty list, so
 * the page never changes height.
 *
 * @param {Object}   props
 * @param {Object[]} props.columns   Columns: `{ id, label, align }`.
 * @param {number}   props.rowCount  Number of rows.
 * @param {string}   props.density   Density of the list (compact, balanced, comfortable).
 * @param {boolean}  props.hasSecondLine Whether the rows have a second line under the name.
 * @param {boolean}  props.isWaiting     Whether the rows are loading.
 */
const GhostTable = ( {
	columns,
	rowCount,
	density,
	hasSecondLine = false,
	isWaiting = false,
} ) => (
	<table
		className={ `dataviews-view-table bbpa-ghost-table has-${ density }-density${
			isWaiting ? ' is-waiting' : ''
		}` }
		aria-hidden="true"
	>
		<thead>
			<tr className="dataviews-view-table__row">
				{ columns.map( ( column ) => (
					<th key={ column.id } style={ { textAlign: column.align } }>
						<span className="bbpa-ghost-table__title">
							{ column.label }
						</span>
					</th>
				) ) }
			</tr>
		</thead>
		<tbody>
			{ Array.from( { length: rowCount }, ( _, row ) => (
				<tr
					key={ row }
					className="dataviews-view-table__row"
					style={ { '--bbpa-order': row } }
				>
					{ columns.map( ( column, index ) => (
						<td key={ column.id } style={ { textAlign: column.align } }>
							<div
								className="dataviews-view-table__cell-content-wrapper"
								style={ { justifyItems: column.align } }
							>
								<span
									className="bbpa-ghost-table__bar"
									style={ { width: getBarWidth( column, index, row ) } }
								/>
								{ hasSecondLine && index === 0 ? (
									<span className="bbpa-ghost-table__bar bbpa-ghost-table__bar--second" />
								) : null }
							</div>
						</td>
					) ) }
				</tr>
			) ) }
		</tbody>
	</table>
);

export default GhostTable;
