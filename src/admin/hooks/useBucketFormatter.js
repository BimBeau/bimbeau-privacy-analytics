import { useCallback, useMemo } from '@wordpress/element';

import { getAdminLocale } from '../lib/date';
import { parseTimeBucketDate } from '../lib/timeBuckets';

/**
 * Writes the buckets of a chart: "21 Dec" or "09:00" on the axis, "Mon, 21 December" in the
 * bubble.
 *
 * @param {boolean} isHourly Whether the points are hours of a day instead of days.
 * @return {Function} `formatBucket( bucket, isLong )`.
 */
const useBucketFormatter = ( isHourly = false ) => {
	const formatters = useMemo( () => {
		// Buckets are site dates already: they are read and written in UTC, without any shift.
		const build = ( options ) =>
			new Intl.DateTimeFormat( getAdminLocale(), {
				...options,
				timeZone: 'UTC',
			} );

		return {
			axisDate: build( { day: '2-digit', month: 'short' } ),
			axisHour: build( {
				hour: '2-digit',
				minute: '2-digit',
				hour12: false,
			} ),
			longDate: build( {
				weekday: 'short',
				day: 'numeric',
				month: 'long',
			} ),
		};
	}, [] );

	return useCallback(
		( bucket, isLong ) => {
			const date = parseTimeBucketDate( bucket );
			if ( ! date ) {
				return bucket;
			}

			if ( ! isLong ) {
				return (
					isHourly ? formatters.axisHour : formatters.axisDate
				).format( date );
			}

			const day = formatters.longDate.format( date );

			return isHourly
				? `${ day }, ${ formatters.axisHour.format( date ) }`
				: day;
		},
		[ formatters, isHourly ]
	);
};

export default useBucketFormatter;
