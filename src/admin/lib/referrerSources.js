import { __, sprintf } from '@wordpress/i18n';

import { getChannelKey, getChannelLabel } from './channelLabels';

const PAID_CHANNELS = [ 'paid-search', 'paid-social' ];

/**
 * Rows of `/referrer-sources`: one per referring site and channel. The dashboard card and the Referring
 * sites screen read the same rows with the same names, so that they always show the same figures.
 */

export const getReferrerSourceDomain = ( item ) => item?.referrer_domain || '';

/**
 * Name of a row without referring site: a direct visit, or the channel the visit was attributed to when
 * the browser or the app sent no site.
 *
 * @param {Object} item Row.
 */
export const getReferrerSourceLabel = ( item ) => {
	const domain = getReferrerSourceDomain( item );
	if ( domain ) {
		return domain;
	}

	const directLabel = __( 'Direct', 'bimbeau-privacy-analytics' );
	const channel = getChannelLabel( item?.source_category || directLabel );

	return channel === directLabel
		? directLabel
		: sprintf(
				// The browser or app sent no referring site: name the channel the visit was attributed to.
				/* translators: %s: acquisition channel, such as Paid search. */
				__( '%s (site not shared)', 'bimbeau-privacy-analytics' ),
				channel
		  );
};

/**
 * Same name, for a list without a channel column: the ads of a site are told apart from its other visits.
 *
 * @param {string} label Domain, not used: the row holds everything.
 * @param {Object} item  Row.
 */
export const getReferrerSourceFullLabel = ( label, item ) => {
	const name = getReferrerSourceLabel( item );

	return getReferrerSourceDomain( item ) &&
		PAID_CHANNELS.includes( getChannelKey( item?.source_category ) )
		? `${ name } · ${ getChannelLabel( item.source_category ) }`
		: name;
};

export const getReferrerSourceKey = ( item ) =>
	`${ getReferrerSourceDomain( item ) }::${ item?.source_category || '' }`;
