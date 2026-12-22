import {
	LuChartColumn,
	LuDownload,
	LuEye,
	LuFileText,
	LuLayers,
	LuLock,
	LuMail,
	LuMapPin,
	LuMessageSquare,
	LuMousePointerClick,
	LuPencil,
	LuPlay,
	LuRefreshCw,
	LuRoute,
	LuServer,
	LuShieldCheck,
	LuShoppingCart,
	LuSlidersHorizontal,
	LuSmartphone,
} from 'react-icons/lu';

const ICONS = {
	app: LuSmartphone,
	chart: LuChartColumn,
	cities: LuMapPin,
	contact: LuMessageSquare,
	editor: LuPencil,
	email: LuMail,
	export: LuDownload,
	funnel: LuRoute,
	guarantee: LuShieldCheck,
	menu: LuSlidersHorizontal,
	page: LuFileText,
	play: LuPlay,
	rate: LuLayers,
	secure: LuLock,
	server: LuServer,
	store: LuShoppingCart,
	tracking: LuMousePointerClick,
	updates: LuRefreshCw,
	views: LuEye,
};

/**
 * Decorative icon of the "Upgrade to Pro" page.
 *
 * @param {Object} props      Component props.
 * @param {string} props.name Icon name.
 * @param {number} props.size Size in pixels.
 */
const PricingIcon = ( { name, size = 18 } ) => {
	const Icon = ICONS[ name ];

	return Icon ? (
		<Icon
			className="bbpa-pricing__icon"
			size={ size }
			aria-hidden="true"
			focusable="false"
		/>
	) : null;
};

export default PricingIcon;
