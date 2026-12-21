/* eslint-disable jsx-a11y/no-redundant-roles, jsx-a11y/no-interactive-element-to-noninteractive-role -- See the note on the table roles below. */
import { useState } from '@wordpress/element';
import { __ } from '@wordpress/i18n';
import { LuLock } from 'react-icons/lu';

const Tick = () => (
	<span className="bbpa-roles-table__tick" aria-hidden="true">
		<svg viewBox="0 0 16 16" width="16" height="16">
			<path d="M3 8.5l3.2 3.2L13 5" pathLength="1" />
		</svg>
	</span>
);

const getCellLabel = ( permission, role ) =>
	`${ permission.title }, ${ role.label }`;

/**
 * Who can open what: one row per role, one column per permission.
 *
 * The roles of the table elements are written out: phones show each row as a block, and browsers
 * then stop announcing it as a table.
 *
 * @param {Object}   props               Component props.
 * @param {Object}   props.administrator Administrator role, always allowed.
 * @param {Array}    props.roles         Other roles that can receive a permission.
 * @param {Array}    props.permissions   Permissions: { key, title, description, isLocked }.
 * @param {Function} props.isAllowed     isAllowed( permissionKey, roleKey ).
 * @param {Function} props.onChange      onChange( permissionKey, roleKey, isChecked ).
 */
const RoleAccessTable = ( {
	administrator,
	roles,
	permissions,
	isAllowed,
	onChange,
} ) => {
	const [ pointedColumn, setPointedColumn ] = useState( '' );
	const getColumnClass = ( permission ) =>
		permission.key === pointedColumn ? 'is-pointed' : undefined;
	const isColumnLocked = permissions.some(
		( permission ) => permission.isLocked
	);

	return (
		<>
			<table
				className="bbpa-roles-table"
				role="table"
				aria-label={ __( 'Role access', 'bimbeau-privacy-analytics' ) }
				onPointerLeave={ () => setPointedColumn( '' ) }
			>
				<thead role="rowgroup">
					<tr role="row">
						<th role="columnheader" scope="col">
							{ __( 'Role', 'bimbeau-privacy-analytics' ) }
						</th>
						{ permissions.map( ( permission ) => (
							<th
								key={ permission.key }
								role="columnheader"
								scope="col"
								className={ getColumnClass( permission ) }
							>
								<span className="bbpa-roles-table__permission">
									{ permission.title }
									{ permission.isLocked ? (
										<LuLock
											size={ 13 }
											aria-hidden="true"
										/>
									) : null }
								</span>
								<span className="bbpa-roles-table__description">
									{ permission.description }
								</span>
							</th>
						) ) }
					</tr>
				</thead>
				<tbody role="rowgroup">
					{ administrator ? (
						<tr role="row" className="is-locked">
							<th role="rowheader" scope="row">
								<span className="bbpa-roles-table__role">
									{ administrator.label }
									<LuLock size={ 13 } aria-hidden="true" />
								</span>
								<span className="bbpa-roles-table__reason">
									{ __(
										'Always allowed: administrators manage the plugin.',
										'bimbeau-privacy-analytics'
									) }
								</span>
							</th>
							{ permissions.map( ( permission ) => (
								<td
									key={ permission.key }
									role="cell"
									className={ getColumnClass( permission ) }
								>
									<span className="bbpa-roles-table__cell">
										<input
											type="checkbox"
											className="bbpa-roles-table__input"
											aria-label={ getCellLabel(
												permission,
												administrator
											) }
											checked
											disabled
											readOnly
										/>
										<Tick />
									</span>
								</td>
							) ) }
						</tr>
					) : null }
					{ roles.map( ( role ) => (
						<tr key={ role.key } role="row">
							<th role="rowheader" scope="row">
								<span className="bbpa-roles-table__role">
									{ role.label }
								</span>
							</th>
							{ permissions.map( ( permission ) => (
								<td
									key={ permission.key }
									role="cell"
									className={ getColumnClass( permission ) }
									onPointerEnter={ () =>
										setPointedColumn( permission.key )
									}
								>
									{ /* The checkbox covers the whole cell. */ }
									<span className="bbpa-roles-table__cell">
										<input
											type="checkbox"
											className="bbpa-roles-table__input"
											aria-label={ getCellLabel(
												permission,
												role
											) }
											checked={ isAllowed(
												permission.key,
												role.key
											) }
											disabled={ Boolean(
												permission.isLocked
											) }
											onChange={ ( event ) =>
												onChange(
													permission.key,
													role.key,
													event.target.checked
												)
											}
										/>
										<Tick />
									</span>
								</td>
							) ) }
						</tr>
					) ) }
				</tbody>
			</table>
			{ isColumnLocked ? (
				<p className="bbpa-roles-table__note">
					<LuLock size={ 13 } aria-hidden="true" />
					{ __(
						'Only administrators can change who opens the Account page.',
						'bimbeau-privacy-analytics'
					) }
				</p>
			) : null }
		</>
	);
};

export default RoleAccessTable;
