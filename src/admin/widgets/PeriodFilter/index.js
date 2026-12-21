import { useEffect, useMemo, useRef, useState } from '@wordpress/element';
import { __, _n, sprintf } from '@wordpress/i18n';
import { Button, Popover } from '@wordpress/components';
import { DayPicker } from 'react-day-picker';

import BottomSheet from '../../components/BottomSheet';
import FeatureIcon from '../../components/icons/FeatureIcon';
import useMediaQuery from '../../hooks/useMediaQuery';
import { PERIOD_PRESET_OPTIONS, RANGE_PRESET_OPTIONS } from '../../constants';
import {
	formatDate,
	formatDateStringForLocale,
	getAdminLocale,
	getPresetForRange,
	getPreviousRange,
	getRangeFromSelection,
	getShiftedRange,
	isRangeWithinMaxDays,
	MAX_CUSTOM_RANGE_DAYS,
	parseDateString,
} from '../../lib/date';
import { formatNumber } from '../../lib/formatters';
import { animateElement, DURATION_MORPH } from '../../lib/motion';
import { PHONE_QUERY } from '../../lib/viewport';

let periodFilterInstanceCount = 0;

const TABLET_QUERY = '(max-width: 1024px)';

const CalendarNavIconLeft = ( props ) => (
	<FeatureIcon name="chevronLeft" size={ 12 } { ...props } />
);

const CalendarNavIconRight = ( props ) => (
	<FeatureIcon name="chevronRight" size={ 12 } { ...props } />
);

// Periods offered first on phones, in one tap; the others are under "Exact dates".
const PHONE_PRESETS = [ '7d', '30d', '90d', 'this-month', '12m' ];

const getDayCount = ( from, to ) =>
	Math.round( ( to - from ) / ( 24 * 60 * 60 * 1000 ) ) + 1;

const formatRangeLabel = ( range, options ) =>
	sprintf(
		/* translators: 1: start date, 2: end date. */
		__( '%1$s – %2$s', 'bimbeau-privacy-analytics' ),
		formatDateStringForLocale( range.start, options ),
		formatDateStringForLocale( range.end, options )
	);

const PRESET_GROUPS = [
	{
		key: 'rolling',
		label: __( 'Rolling periods', 'bimbeau-privacy-analytics' ),
		options: PERIOD_PRESET_OPTIONS.filter(
			( option ) => option.group !== 'calendar'
		),
	},
	{
		key: 'calendar',
		label: __( 'Calendar periods', 'bimbeau-privacy-analytics' ),
		options: PERIOD_PRESET_OPTIONS.filter(
			( option ) => option.group === 'calendar'
		),
	},
];

const PeriodFilter = ( { value, onChange, isCompact = false } ) => {
	const isTabletOrMobileViewport = useMediaQuery( TABLET_QUERY );
	const isPhoneViewport = useMediaQuery( PHONE_QUERY );
	const [ instanceId ] = useState( () => ++periodFilterInstanceCount );
	const fromInputId = `bbpa-period-filter-from-${ instanceId }`;
	const toInputId = `bbpa-period-filter-to-${ instanceId }`;
	const adminLocale = useMemo( () => getAdminLocale(), [] );
	const calendarFormatters = useMemo( () => {
		const captionFormatter = new Intl.DateTimeFormat( adminLocale, {
			month: 'long',
			year: 'numeric',
		} );
		const monthFormatter = new Intl.DateTimeFormat( adminLocale, {
			month: 'long',
		} );
		const weekdayFormatter = new Intl.DateTimeFormat( adminLocale, {
			weekday: 'short',
		} );
		const yearFormatter = new Intl.DateTimeFormat( adminLocale, {
			year: 'numeric',
		} );

		return {
			formatCaption: ( date ) => captionFormatter.format( date ),
			formatMonthCaption: ( date ) => monthFormatter.format( date ),
			formatWeekdayName: ( date ) =>
				weekdayFormatter.format( date ).replace( /\.$/u, '' ),
			formatYearCaption: ( date ) => yearFormatter.format( date ),
		};
	}, [ adminLocale ] );
	const calendarLabels = useMemo( () => {
		const weekdayFormatter = new Intl.DateTimeFormat( adminLocale, {
			weekday: 'long',
		} );

		return {
			labelNext: () => __( 'Next', 'bimbeau-privacy-analytics' ),
			labelPrevious: () => __( 'Previous', 'bimbeau-privacy-analytics' ),
			labelWeekday: ( date ) => weekdayFormatter.format( date ),
		};
	}, [ adminLocale ] );
	const range = useMemo( () => getRangeFromSelection( value ), [ value ] );
	const selectedRange = useMemo(
		() => ( {
			from: parseDateString( range.start ),
			to: parseDateString( range.end ),
		} ),
		[ range.end, range.start ]
	);
	const activePreset = value?.type === 'preset' ? value.preset : null;
	const getPresetLabel = ( option ) =>
		isTabletOrMobileViewport ? option.labelShort : option.labelLong;
	const activePresetOption = PERIOD_PRESET_OPTIONS.find(
		( option ) => option.value === activePreset
	);
	const activePresetLabel = activePresetOption
		? getPresetLabel( activePresetOption )
		: __( 'Custom', 'bimbeau-privacy-analytics' );
	const [ isOpen, setIsOpen ] = useState( false );
	const [ draftRange, setDraftRange ] = useState( null );
	const [ calendarMonth, setCalendarMonth ] = useState( null );
	// Range shown while the pointer is over a second day or a shortcut, before any click.
	const [ hoveredDay, setHoveredDay ] = useState( null );
	const [ hoveredPreset, setHoveredPreset ] = useState( null );
	const [ isExactDates, setIsExactDates ] = useState( false );
	const triggerRef = useRef( null );
	const triggerPresetRef = useRef( null );
	const panelRef = useRef( null );
	const shownRange = useRef( null );
	const presetButtonRefs = useRef( {} );
	const numberOfMonths = isTabletOrMobileViewport ? 1 : 2;
	const rangeLabel = formatRangeLabel( range, { shortYear: true } );
	const comparisonRange = useMemo( () => getPreviousRange( range ), [ range ] );
	const comparisonLabel = comparisonRange
		? sprintf(
				/* translators: %s: date range of the comparison period, e.g. "10/08/26 – 08/09/26". */
				__( 'vs %s', 'bimbeau-privacy-analytics' ),
				formatRangeLabel( comparisonRange, { shortYear: true } )
		  )
		: '';
	const today = useMemo( () => {
		const date = new Date();
		date.setHours( 0, 0, 0, 0 );

		return date;
	}, [] );
	const minSelectableDate = useMemo( () => {
		const date = new Date( today );
		date.setDate( date.getDate() - ( MAX_CUSTOM_RANGE_DAYS - 1 ) );
		return date;
	}, [ today ] );
	const previousRange = useMemo( () => {
		const shifted = getShiftedRange( range, -1 );
		const shiftedStart = parseDateString( shifted?.start );

		return shiftedStart && shiftedStart >= minSelectableDate
			? shifted
			: null;
	}, [ minSelectableDate, range ] );
	const nextRange = useMemo(
		() =>
			parseDateString( range.end ) < today
				? getShiftedRange( range, 1 )
				: null,
		[ range, today ]
	);
	const disabledDays = useMemo(
		() => [ { before: minSelectableDate }, { after: today } ],
		[ minSelectableDate, today ]
	);
	const previewedRange = useMemo( () => {
		if ( hoveredPreset ) {
			const presetRange = getRangeFromSelection( {
				type: 'preset',
				preset: hoveredPreset,
			} );

			return {
				from: parseDateString( presetRange.start ),
				to: parseDateString( presetRange.end ),
			};
		}

		if ( draftRange?.from && ! draftRange.to && hoveredDay ) {
			return hoveredDay < draftRange.from
				? { from: hoveredDay, to: draftRange.from }
				: { from: draftRange.from, to: hoveredDay };
		}

		return draftRange;
	}, [ draftRange, hoveredDay, hoveredPreset ] );
	const isDraftComplete = Boolean(
		draftRange?.from &&
			draftRange?.to &&
			isRangeWithinMaxDays(
				formatDate( draftRange.from ),
				formatDate( draftRange.to )
			)
	);
	const previewedDays =
		previewedRange?.from && previewedRange?.to
			? getDayCount( previewedRange.from, previewedRange.to )
			: 0;
	const previewedComparison = previewedDays
		? getPreviousRange( {
				start: formatDate( previewedRange.from ),
				end: formatDate( previewedRange.to ),
		  } )
		: null;

	// The calendar opens on the month of the end date, with the month before it on the left
	// when two months are shown.
	const getInitialMonth = () => {
		const end = selectedRange.to || today;

		return new Date(
			end.getFullYear(),
			end.getMonth() - ( numberOfMonths - 1 ),
			1
		);
	};

	useEffect( () => {
		if ( isOpen ) {
			setDraftRange( selectedRange );
			return;
		}

		setDraftRange( null );
		setHoveredDay( null );
		setHoveredPreset( null );
		setIsExactDates( false );
	}, [ isOpen, selectedRange ] );

	// The name of the period lights up when it changes, whatever changed it.
	useEffect( () => {
		const key = `${ range.start }/${ range.end }`;

		if ( shownRange.current && shownRange.current !== key ) {
			animateElement(
				triggerPresetRef.current,
				[
					{
						background: 'var(--wp-admin-theme-color)',
						color: '#fff',
					},
					{},
				],
				{ duration: DURATION_MORPH }
			);
		}
		shownRange.current = key;
	}, [ range.end, range.start ] );

	useEffect( () => {
		if ( ! isOpen || ! activePreset || isPhoneViewport ) {
			return;
		}

		presetButtonRefs.current?.[ activePreset ]?.focus();
	}, [ activePreset, isOpen, isPhoneViewport ] );

	const openPanel = () => {
		setCalendarMonth( getInitialMonth() );
		setIsOpen( true );
	};

	const closePanel = () => {
		const animation = animateElement(
			panelRef.current?.closest( '.components-popover__content' ),
			[
				{ opacity: 1, transform: 'none' },
				{ opacity: 0, transform: 'scale(0.98) translateY(-4px)' },
			],
			{ duration: 130, easing: 'ease-in', fill: 'forwards' }
		);

		if ( ! animation ) {
			setIsOpen( false );
			return;
		}
		animation.onfinish = () => setIsOpen( false );
	};

	const handlePresetChange = ( preset ) => {
		if ( ! preset ) {
			return;
		}

		onChange( { type: 'preset', preset } );
		closePanel();
	};

	const handleShift = ( shiftedRange ) => {
		if ( ! shiftedRange ) {
			return;
		}

		const preset = getPresetForRange( shiftedRange, RANGE_PRESET_OPTIONS );

		onChange(
			preset
				? { type: 'preset', preset }
				: { type: 'custom', start: shiftedRange.start, end: shiftedRange.end }
		);
	};

	const handleDayClick = ( day ) => {
		if ( day > today ) {
			return;
		}

		if ( ! draftRange?.from || draftRange?.to ) {
			setDraftRange( {
				from: day,
				to: undefined,
			} );
			return;
		}

		// The two days can be chosen in any order.
		setDraftRange(
			day < draftRange.from
				? { from: day, to: draftRange.from }
				: { from: draftRange.from, to: day }
		);
	};

	const handleDateInputChange = ( key, inputValue ) => {
		const date = parseDateString( inputValue );

		if ( ! date || date < minSelectableDate || date > today ) {
			return;
		}

		let nextDraft = {
			from: draftRange?.from || selectedRange.from,
			to: draftRange?.to || selectedRange.to,
			[ key ]: date,
		};

		if ( nextDraft.from && nextDraft.to && nextDraft.from > nextDraft.to ) {
			nextDraft = { from: nextDraft.to, to: nextDraft.from };
		}

		setDraftRange( nextDraft );

		const visibleMonth = nextDraft.to || nextDraft.from;
		setCalendarMonth(
			new Date(
				visibleMonth.getFullYear(),
				visibleMonth.getMonth() - ( numberOfMonths - 1 ),
				1
			)
		);
	};

	const handleApply = () => {
		if ( ! isDraftComplete ) {
			return;
		}

		const nextSelection = {
			start: formatDate( draftRange.from ),
			end: formatDate( draftRange.to ),
		};
		const preset = getPresetForRange( nextSelection, RANGE_PRESET_OPTIONS );

		onChange(
			preset
				? { type: 'preset', preset }
				: { type: 'custom', ...nextSelection }
		);
		closePanel();
	};

	const presetButtons = PRESET_GROUPS.map( ( group ) => (
		<div
			key={ group.key }
			className="bbpa-period-filter__preset-group"
			role="group"
			aria-label={ group.label }
		>
			<span
				className="bbpa-period-filter__presets-label"
				aria-hidden="true"
			>
				{ group.label }
			</span>
			<div className="bbpa-period-filter__presets-links">
				{ group.options.map( ( option ) => {
					const isActive = activePreset === option.value;

					return (
						<Button
							key={ option.value }
							variant="tertiary"
							onClick={ () => handlePresetChange( option.value ) }
							onPointerEnter={ ( event ) =>
								event.pointerType === 'mouse' &&
								setHoveredPreset( option.value )
							}
							onPointerLeave={ () => setHoveredPreset( null ) }
							className={
								isActive
									? 'bbpa-period-filter__preset-link is-active'
									: 'bbpa-period-filter__preset-link'
							}
							aria-pressed={ isActive }
							ref={ ( element ) => {
								if ( element ) {
									presetButtonRefs.current[ option.value ] =
										element;
									return;
								}

								delete presetButtonRefs.current[ option.value ];
							} }
						>
							{ isPhoneViewport
								? option.labelShort
								: option.labelLong }
						</Button>
					);
				} ) }
			</div>
		</div>
	) );

	const formatInputDate = ( date ) => ( date ? formatDate( date ) : '' );

	const panel = (
		<div ref={ panelRef } className="bbpa-period-filter__popover-content">
			<div className="bbpa-period-filter__body">
				<div className="bbpa-period-filter__presets">{ presetButtons }</div>
				<DayPicker
					mode="range"
					numberOfMonths={ numberOfMonths }
					selected={ previewedRange }
					month={ calendarMonth || undefined }
					onMonthChange={ setCalendarMonth }
					onDayClick={ handleDayClick }
					onDayMouseEnter={ setHoveredDay }
					onDayFocus={ setHoveredDay }
					disabled={ disabledDays }
					className="bbpa-period-filter__calendar"
					lang={ adminLocale }
					weekStartsOn={ 1 }
					formatters={ calendarFormatters }
					labels={ calendarLabels }
					components={ {
						IconLeft: CalendarNavIconLeft,
						IconRight: CalendarNavIconRight,
					} }
				/>
			</div>
			<div className="bbpa-period-filter__footer">
				<div className="bbpa-period-filter__inputs">
					<span className="bbpa-period-filter__input">
						<label htmlFor={ fromInputId }>
							{ __( 'From', 'bimbeau-privacy-analytics' ) }
						</label>
						<input
							id={ fromInputId }
							type="date"
							value={ formatInputDate( draftRange?.from ) }
							min={ formatDate( minSelectableDate ) }
							max={ formatDate( today ) }
							onChange={ ( event ) =>
								handleDateInputChange( 'from', event.target.value )
							}
						/>
					</span>
					<span className="bbpa-period-filter__input">
						<label htmlFor={ toInputId }>
							{ __( 'To', 'bimbeau-privacy-analytics' ) }
						</label>
						<input
							id={ toInputId }
							type="date"
							value={ formatInputDate( draftRange?.to ) }
							min={ formatDate( minSelectableDate ) }
							max={ formatDate( today ) }
							onChange={ ( event ) =>
								handleDateInputChange( 'to', event.target.value )
							}
						/>
					</span>
				</div>
				<p className="bbpa-period-filter__comparison">
					{ previewedComparison
						? sprintf(
								/* translators: 1: number of days of the chosen period, 2: date range of the period before it. */
								_n(
									'%1$s day, compared with %2$s',
									'%1$s days, compared with %2$s',
									previewedDays,
									'bimbeau-privacy-analytics'
								),
								formatNumber( previewedDays ),
								formatRangeLabel( previewedComparison )
						  )
						: __(
								'Choose the last day of the period.',
								'bimbeau-privacy-analytics'
						  ) }
				</p>
				<div className="bbpa-period-filter__actions">
					<Button variant="tertiary" onClick={ closePanel }>
						{ __( 'Cancel', 'bimbeau-privacy-analytics' ) }
					</Button>
					<Button
						variant="primary"
						onClick={ handleApply }
						disabled={ ! isDraftComplete }
					>
						{ __( 'Apply', 'bimbeau-privacy-analytics' ) }
					</Button>
				</div>
			</div>
		</div>
	);

	const phonePresets = PERIOD_PRESET_OPTIONS.filter(
		( { value: preset } ) =>
			PHONE_PRESETS.includes( preset ) || preset === activePreset
	);
	const renderSheet = ( close ) =>
		isExactDates ? (
			<div className="bbpa-period-filter__exact">{ panel }</div>
		) : (
			<ul className="bbpa-period-filter__choices">
				{ phonePresets.map( ( option ) => (
					<li key={ option.value }>
						<Button
							className="bbpa-period-filter__choice"
							aria-pressed={ activePreset === option.value }
							onClick={ () =>
								close( () =>
									onChange( {
										type: 'preset',
										preset: option.value,
									} )
								)
							}
						>
							<span>{ option.labelLong }</span>
							<span className="bbpa-period-filter__choice-range">
								{ formatRangeLabel(
									getRangeFromSelection( {
										type: 'preset',
										preset: option.value,
									} ),
									{ shortYear: true }
								) }
							</span>
							<span
								className="bbpa-period-filter__choice-mark"
								aria-hidden="true"
							/>
						</Button>
					</li>
				) ) }
				<li>
					<Button
						className="bbpa-period-filter__choice"
						onClick={ () => setIsExactDates( true ) }
					>
						<span>
							{ __(
								'Exact dates and other periods',
								'bimbeau-privacy-analytics'
							) }
						</span>
						<FeatureIcon name="chevronRight" size={ 18 } />
					</Button>
				</li>
			</ul>
		);

	return (
		<div
			className={
				isCompact
					? 'bbpa-period-filter bbpa-period-filter--compact'
					: 'bbpa-period-filter'
			}
		>
			<div className="bbpa-period-filter__header">
				<div className="bbpa-period-filter__control">
					<Button
						className="bbpa-period-filter__step"
						onClick={ () => handleShift( previousRange ) }
						disabled={ ! previousRange }
						label={ __( 'Previous period', 'bimbeau-privacy-analytics' ) }
						showTooltip
					>
						<FeatureIcon name="chevronLeft" size={ 16 } />
					</Button>
					<Button
						ref={ triggerRef }
						onClick={ () => ( isOpen ? closePanel() : openPanel() ) }
						aria-haspopup="dialog"
						aria-expanded={ isOpen }
						className="bbpa-period-filter__trigger"
					>
						<span
							ref={ triggerPresetRef }
							className="bbpa-period-filter__trigger-preset"
						>
							{ activePresetLabel }
						</span>
						<span className="bbpa-period-filter__trigger-dates">
							<span className="bbpa-period-filter__trigger-range">
								{ rangeLabel }
							</span>
							{ comparisonLabel ? (
								<span className="bbpa-period-filter__trigger-comparison">
									{ comparisonLabel }
								</span>
							) : null }
						</span>
						<FeatureIcon
							name="chevronDown"
							size={ 16 }
							className="bbpa-period-filter__trigger-icon"
						/>
					</Button>
					<Button
						className="bbpa-period-filter__step"
						onClick={ () => handleShift( nextRange ) }
						disabled={ ! nextRange }
						label={ __( 'Next period', 'bimbeau-privacy-analytics' ) }
						showTooltip
					>
						<FeatureIcon name="chevronRight" size={ 16 } />
					</Button>
				</div>
			</div>
			{ isOpen && isPhoneViewport ? (
				<BottomSheet
					title={ __( 'Period', 'bimbeau-privacy-analytics' ) }
					onClose={ () => setIsOpen( false ) }
					className="bbpa-period-filter__sheet"
				>
					{ renderSheet }
				</BottomSheet>
			) : null }
			{ isOpen && ! isPhoneViewport ? (
				<Popover
					anchor={ triggerRef.current }
					onClose={ closePanel }
					placement="bottom-end"
					focusOnMount={ false }
					animate={ false }
					offset={ 6 }
					className="bbpa-period-filter__popover"
				>
					{ panel }
				</Popover>
			) : null }
		</div>
	);
};

export default PeriodFilter;
