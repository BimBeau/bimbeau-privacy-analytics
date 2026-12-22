<?php

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

/**
 * "Upgrade to Pro" page of the Free version.
 *
 * The page presents the Pro version, reads its prices through the pricing request of the Freemius
 * SDK and opens the Freemius checkout. The pricing page of Freemius itself stays available with
 * `?bbpa_pricing_view=freemius`, and every checkout request still goes to Freemius.
 */

/**
 * Check whether the pricing screen shows the page of the plugin instead of the Freemius one.
 *
 * @param object $freemius Freemius instance.
 */
function bbpa_should_render_pricing_page(object $freemius): bool
{
    if (bbpa_get_admin_request_scalar(INPUT_GET, 'checkout') !== '') {
        return false;
    }

    if (bbpa_get_admin_request_scalar(INPUT_GET, 'bbpa_pricing_view') === 'freemius') {
        return false;
    }

    foreach (['is_premium', 'get_id', 'get_ajax_action', 'get_ajax_security'] as $method) {
        if (!is_callable([$freemius, $method])) {
            return false;
        }
    }

    return !$freemius->is_premium() && !bbpa_should_render_active_license_message($freemius);
}

/**
 * Return the address of the pricing page of Freemius.
 */
function bbpa_get_freemius_pricing_view_url(): string
{
    $url = admin_url('admin.php?page=' . BBPA_SLUG . '-pricing&bbpa_pricing_view=freemius');
    $language = bbpa_get_admin_request_scalar(INPUT_GET, 'language');

    return $language !== '' ? add_query_arg('language', rawurlencode($language), $url) : $url;
}

/**
 * Return the address of an asset that ships with the plugin, or an empty string when it is missing.
 *
 * @param string $relative_path Path from the plugin directory.
 */
function bbpa_get_pricing_page_asset_url(string $relative_path): string
{
    try {
        bbpa_safe_existing_file(BBPA_PATH, $relative_path);
    } catch (RuntimeException | InvalidArgumentException $exception) {
        return '';
    }

    return esc_url_raw(add_query_arg('ver', BBPA_VERSION, BBPA_URL . $relative_path));
}

/**
 * Return the screenshots of the Pro version, in French for French users and in English otherwise.
 *
 * @return array<string, string> Image address by feature, without the images that are not in the package.
 */
function bbpa_get_pricing_page_screens(): array
{
    $language = bbpa_get_current_language_code() === 'fr' ? 'fr' : 'en';
    $screens = [];

    foreach (['tracking', 'funnel', 'page', 'store', 'cities', 'export', 'app', 'editor', 'email'] as $feature) {
        $screens[$feature] = bbpa_get_pricing_page_asset_url('assets/images/pricing/' . $language . '/' . $feature . '.webp');
    }

    return array_filter($screens);
}

/**
 * Build the configuration read by the page (window.BBPAPricing).
 *
 * @param object $freemius Freemius instance.
 * @return array<string, mixed>
 */
function bbpa_get_pricing_page_config(object $freemius): array
{
    $user_locale = (string) get_user_locale();
    $site_url = 'https://bimbeau-privacy-analytics.com/' . (bbpa_get_current_language_code() === 'fr' ? 'fr/' : '');
    $billing_cycle = sanitize_key(bbpa_get_admin_request_scalar(INPUT_GET, 'billing_cycle'));
    $freemius_images = 'vendor/freemius/assets/js/pricing/';

    return [
        'rootId' => 'bbpa-pricing-page',
        // Same request as the pricing page of Freemius: the prices are always the ones it sells.
        'requestUrl' => add_query_arg(
            [
                'module_id' => (string) $freemius->get_id(),
                'action' => $freemius->get_ajax_action('pricing_ajax_action'),
                'security' => $freemius->get_ajax_security('pricing_ajax_action'),
            ],
            admin_url('admin-ajax.php')
        ),
        'freemiusUrl' => bbpa_get_freemius_pricing_view_url(),
        'contactUrl' => current_user_can(bbpa_get_panel_capability('contact'))
            ? admin_url('admin.php?page=' . BBPA_SLUG . '-contact')
            : $site_url . 'help/contact-support/',
        'demoUrl' => $site_url . 'demo/',
        'refundPolicyUrl' => $site_url . 'legal/refund-policy/',
        'locale' => preg_match('/^([a-z]{2,3})(?:_([A-Z]{2}))?/', $user_locale, $parts) === 1
            ? $parts[1] . (isset($parts[2]) ? '-' . $parts[2] : '')
            : 'en-US',
        'currency' => bbpa_get_freemius_default_currency('usd'),
        'billingCycle' => $billing_cycle,
        // Prices in euros include VAT for users in France, like the pricing page of the product site.
        'vatRate' => $user_locale === 'fr_FR' ? 0.2 : 0,
        'screens' => bbpa_get_pricing_page_screens(),
        'badges' => [
            'cards' => bbpa_get_pricing_page_asset_url('assets/images/pricing/payment-cards.svg'),
            'mcafee' => bbpa_get_pricing_page_asset_url($freemius_images . 'd65812c447b4523b42d59018e1c0bb53.png'),
            'cloudflare' => bbpa_get_pricing_page_asset_url($freemius_images . '45da596e2b512ffc3bb638baaf0fdc4e.png'),
        ],
    ];
}

/**
 * Print the root element of the page.
 *
 * The link to the Freemius page is part of the loading message: it appears after a few seconds
 * (admin/css/boot-fallback.css) when the script of the page did not start.
 */
function bbpa_render_pricing_page(): void
{
    ?>
    <div class="wrap bbpa-pricing-wrap">
        <hr class="wp-header-end">
        <div id="bbpa-pricing-page">
            <div class="bbpa-pricing-fallback">
                <p role="status"><?php esc_html_e('Loading, please wait…', 'bimbeau-privacy-analytics'); ?></p>
                <p class="bbpa-pricing-fallback__link">
                    <a class="button" href="<?php echo esc_url(bbpa_get_freemius_pricing_view_url()); ?>"><?php esc_html_e('Open the Freemius page', 'bimbeau-privacy-analytics'); ?></a>
                </p>
            </div>
        </div>
    </div>
    <?php
}

/**
 * Enqueue the admin bundle and the configuration of the page.
 */
function bbpa_enqueue_pricing_page_assets(): void
{
    if (bbpa_get_requested_admin_page_slug() !== BBPA_SLUG . '-pricing') {
        return;
    }

    $freemius = bbpa_get_freemius_instance();
    if (null === $freemius || !bbpa_should_render_pricing_page($freemius)) {
        return;
    }

    bbpa_enqueue_admin_app_assets('dashboard', false);

    $config = wp_json_encode(bbpa_get_pricing_page_config($freemius));
    if (is_string($config)) {
        wp_add_inline_script('bbpa-admin', 'window.BBPAPricing = ' . $config . ';', 'before');
    }
}
