<?php

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

/**
 * WordPress Dashboard widget integration for BimBeau Privacy Analytics KPIs.
 */

/**
 * Register the BimBeau Privacy Analytics WordPress Dashboard widget.
 */
function bbpa_register_dashboard_widget(): void
{
    if (!bbpa_current_user_can_access_panel('dashboard')) {
        return;
    }

    wp_add_dashboard_widget(
        'bbpa_dashboard_widget',
        sprintf(
            /* translators: %s: Resolved plugin label shown in the WordPress admin. */
            __('%s overview', 'bimbeau-privacy-analytics'),
            bbpa_get_plugin_label()
        ),
        'bbpa_render_dashboard_widget'
    );

    // Registered with the widget, before the head is printed: the widget never shows without its styles.
    wp_enqueue_style(
        'bbpa-dashboard-widget',
        BBPA_URL . 'admin/css/dashboard-widget.css',
        [],
        bbpa_get_asset_file_version('admin/css/dashboard-widget.css')
    );
}

/**
 * Check whether the BimBeau Privacy Analytics dashboard admin page is available.
 */
function bbpa_is_dashboard_page_available(): bool
{
    if (!bbpa_current_user_can_access_panel('dashboard')) {
        return false;
    }

    foreach (bbpa_get_admin_panels() as $panel) {
        if (!is_array($panel)) {
            continue;
        }

        $panel_name = isset($panel['name']) ? sanitize_key((string) $panel['name']) : '';
        if ($panel_name === 'dashboard') {
            return true;
        }
    }

    return false;
}

/**
 * Fetch dashboard widget KPI payload using existing admin controller logic.
 */
function bbpa_get_dashboard_widget_payload(): array
{
    if (!class_exists('BBPA_Admin_Controller')) {
        return [];
    }

    $controller = new BBPA_Admin_Controller();
    $request = new WP_REST_Request('GET', '/bbpa/internal/v1/admin/kpis');
    $response = $controller->get_kpis($request);

    if (!($response instanceof WP_REST_Response)) {
        return [];
    }

    $data = $response->get_data();
    return is_array($data) ? $data : [];
}

/**
 * Human visitors and excluded robots of the widget period, counted like the dashboard.
 *
 * Visitors come from the overview report used by the Visitors card of the plugin dashboard; robots are the bot rows
 * listed by the Robots tab of the Visitors report for the same days.
 *
 * @param array<string, mixed> $range Reporting range with `start` and `end` days (`Y-m-d`).
 * @return array{visitors: int|null, robots: int, previous_visitors: int|null}
 */
function bbpa_get_dashboard_widget_visitor_counts(array $range): array
{
    $counts = ['visitors' => null, 'robots' => 0, 'previous_visitors' => null];
    $start = isset($range['start']) ? (string) $range['start'] : '';
    $end = isset($range['end']) ? (string) $range['end'] : '';

    if (class_exists('BBPA_Report_Controller')) {
        $controller = new BBPA_Report_Controller();
        $request = new WP_REST_Request('GET', '/bbpa/v1/overview');
        if ($start !== '' && $end !== '') {
            $request->set_param('start', $start);
            $request->set_param('end', $end);
        }
        $data = $controller->get_overview($request)->get_data();
        if (is_array($data) && isset($data['overview']['visitors'])) {
            $counts['visitors'] = (int) $data['overview']['visitors'];
        }
        if (is_array($data) && isset($data['comparison']['overview']['visitors'])) {
            $counts['previous_visitors'] = (int) $data['comparison']['overview']['visitors'];
        }
    }

    if ($start === '' || $end === '' || !function_exists('bbpa_get_site_day_bounds') || !function_exists('bbpa_sql_table_name')) {
        return $counts;
    }

    global $wpdb;
    $visitors_table = bbpa_sql_table_name('bbpa_visitors');
    if ($wpdb->get_var($wpdb->prepare('SHOW TABLES LIKE %s', $visitors_table)) !== $visitors_table) { // phpcs:ignore WordPress.DB.DirectDatabaseQuery -- Table probe.
        return $counts;
    }

    $bounds = bbpa_get_site_day_bounds($start, $end);
    // phpcs:disable WordPress.DB.PreparedSQL.InterpolatedNotPrepared,WordPress.DB.DirectDatabaseQuery -- Internal table name; read-only count.
    $counts['robots'] = (int) $wpdb->get_var(
        $wpdb->prepare(
            "SELECT COUNT(*) FROM {$visitors_table} WHERE last_view_at BETWEEN %d AND %d AND device_class = %s",
            (int) $bounds[0],
            (int) $bounds[1],
            'bot'
        )
    );
    // phpcs:enable

    return $counts;
}

/**
 * Visitors of each day of the widget period, from the report behind the chart of the plugin dashboard.
 *
 * The report keeps its answer in the plugin cache, shared with that chart.
 *
 * @param array<string, mixed> $range Reporting range with `start` and `end` days (`Y-m-d`).
 * @return array<string, int> Visitors by day (`Y-m-d`), oldest first.
 */
function bbpa_get_dashboard_widget_daily_visitors(array $range): array
{
    $start = isset($range['start']) ? (string) $range['start'] : '';
    $end = isset($range['end']) ? (string) $range['end'] : '';
    if ($start === '' || $end === '' || !class_exists('BBPA_Admin_Controller')) {
        return [];
    }

    $request = new WP_REST_Request('GET', '/bbpa/internal/v1/admin/timeseries/day');
    $request->set_param('start', $start);
    $request->set_param('end', $end);
    $data = (new BBPA_Admin_Controller())->get_timeseries_day($request)->get_data();
    $items = is_array($data) && isset($data['items']) && is_array($data['items']) ? $data['items'] : [];

    $visitors = [];
    foreach ($items as $item) {
        if (is_array($item) && isset($item['bucket'])) {
            $visitors[(string) $item['bucket']] = max(0, (int) ($item['visitors'] ?? 0));
        }
    }

    return $visitors;
}

/**
 * Smooth curve through daily values, drawn like the charts of the plugin.
 *
 * @param array<int, int> $values Values, at least two.
 * @param int             $width  Width of the drawing.
 * @param int             $height Height of the drawing: the highest value touches the top.
 * @return string SVG path.
 */
function bbpa_get_dashboard_widget_curve_path(array $values, int $width, int $height): string
{
    $highest = max(1, max($values));
    $last = count($values) - 1;
    $points = [];
    foreach ($values as $index => $value) {
        $points[] = [$width * $index / $last, $height - $height * $value / $highest];
    }

    // Always a dot in a path: before PHP 8, a float turned into text follows the server locale.
    $format = static function (float $number): string {
        return number_format($number, 1, '.', '');
    };
    // A curve that leaves the drawing would show a value that does not exist.
    $limit = static function (float $y) use ($height): float {
        return min($height, max(0, $y));
    };

    $path = 'M' . $format($points[0][0]) . ' ' . $format($points[0][1]);
    for ($index = 1; $index <= $last; $index++) {
        $from = $points[$index - 1];
        $to = $points[$index];
        $before = $points[max(0, $index - 2)];
        $after = $points[min($last, $index + 1)];
        $path .= 'C' . implode(' ', array_map($format, [
            $from[0] + ($to[0] - $before[0]) / 5,
            $limit($from[1] + ($to[1] - $before[1]) / 5),
            $to[0] - ($after[0] - $from[0]) / 5,
            $limit($to[1] - ($after[1] - $from[1]) / 5),
            $to[0],
            $to[1],
        ]));
    }

    return $path;
}

/**
 * Print the curve of the visitors per day.
 *
 * @param array<string, int> $visitors Visitors by day (`Y-m-d`), oldest first.
 */
function bbpa_render_dashboard_widget_curve(array $visitors): void
{
    if (count($visitors) < 2 || max($visitors) <= 0) {
        return;
    }

    $days = array_keys($visitors);
    $highest = max($visitors);
    $highest_day = (string) array_search($highest, $visitors, true);
    $path = bbpa_get_dashboard_widget_curve_path(array_values($visitors), 300, 80);
    /* translators: Date format of the first and last day under a small chart, without the year. See https://www.php.net/manual/datetime.format.php */
    $day_format = __('M j', 'bimbeau-privacy-analytics');
    $label = sprintf(
        /* translators: 1: highest number of visitors in one day, 2: that day. */
        __('Visitors per day. Highest: %1$s, on %2$s.', 'bimbeau-privacy-analytics'),
        number_format_i18n($highest),
        bbpa_format_dashboard_widget_date($highest_day)
    );
    ?>
    <div class="bbpa-widget__curve" role="img" aria-label="<?php echo esc_attr($label); ?>">
        <span class="bbpa-widget__highest" aria-hidden="true"><?php echo esc_html(number_format_i18n($highest)); ?></span>
        <svg viewBox="0 0 300 80" preserveAspectRatio="none" aria-hidden="true" focusable="false">
            <path class="bbpa-widget__area" d="<?php echo esc_attr($path . 'V80H0Z'); ?>" />
            <path class="bbpa-widget__line" d="<?php echo esc_attr($path); ?>" />
        </svg>
        <span class="bbpa-widget__days" aria-hidden="true">
            <span><?php echo esc_html(bbpa_format_dashboard_widget_date($days[0], $day_format)); ?></span>
            <span><?php echo esc_html(bbpa_format_dashboard_widget_date($days[count($days) - 1], $day_format)); ?></span>
        </span>
    </div>
    <?php
}

/**
 * Print the change of the visitors against the previous period, in words.
 *
 * Nothing is printed when the previous period has no visitor: there is nothing to compare with.
 *
 * @param int      $visitors Visitors of the period.
 * @param int|null $previous Visitors of the previous period, or null when unknown.
 */
function bbpa_render_dashboard_widget_change(int $visitors, ?int $previous): void
{
    if ($previous === null || $previous <= 0) {
        return;
    }

    $change = round(100 * ($visitors - $previous) / $previous, 1);
    if ($change === 0.0) {
        echo '<p class="bbpa-widget__change">' . esc_html__('The same as the previous period', 'bimbeau-privacy-analytics') . '</p>';
        return;
    }

    $figure = abs($change);
    // As in the plugin: one decimal under 100, and none when it is zero.
    $decimals = $figure >= 100 || floor($figure) === $figure ? 0 : 1;
    /* translators: %s: number, the whole is a percentage such as "70.1%". */
    $percent = sprintf(__('%s%%', 'bimbeau-privacy-analytics'), number_format_i18n($figure, $decimals));
    $sentence = $change > 0
        /* translators: %s: percentage such as "70.1%". Keep the <strong> tags around the change. */
        ? __('<strong>%s more</strong> than the previous period', 'bimbeau-privacy-analytics')
        /* translators: %s: percentage such as "70.1%". Keep the <strong> tags around the change. */
        : __('<strong>%s fewer</strong> than the previous period', 'bimbeau-privacy-analytics');

    echo '<p class="bbpa-widget__change ' . ($change > 0 ? 'is-up' : 'is-down') . '">'
        . wp_kses(sprintf($sentence, esc_html($percent)), ['strong' => []])
        . '</p>';
}

/**
 * Format a `Y-m-d` reporting day with the site date format.
 *
 * The day is interpreted in the site timezone, so the displayed date is the same
 * calendar day. Values that are not valid `Y-m-d` dates are returned unchanged.
 *
 * @param string $date   Reporting day.
 * @param string $format Date format, the one of the site when empty.
 */
function bbpa_format_dashboard_widget_date(string $date, string $format = ''): string
{
    $day = DateTimeImmutable::createFromFormat('!Y-m-d', $date, wp_timezone());
    if (!$day instanceof DateTimeImmutable || $day->format('Y-m-d') !== $date) {
        return $date;
    }

    $date_format = $format !== '' ? $format : get_option('date_format');
    if (!is_string($date_format) || $date_format === '') {
        $date_format = 'Y-m-d';
    }

    $formatted = wp_date($date_format, $day->getTimestamp(), wp_timezone());

    return is_string($formatted) && $formatted !== '' ? $formatted : $date;
}

/**
 * Format one KPI line of the dashboard widget, with the label separator of the site language.
 *
 * @param string $label Translated KPI label.
 * @param int    $value KPI value.
 * @return string Escaped HTML.
 */
function bbpa_format_dashboard_widget_kpi(string $label, int $value): string
{
    return sprintf(
        /* translators: 1: KPI label, 2: KPI value. */
        esc_html__('%1$s: %2$s', 'bimbeau-privacy-analytics'),
        esc_html($label),
        '<strong>' . esc_html(number_format_i18n($value)) . '</strong>'
    );
}

/**
 * Render the BimBeau Privacy Analytics WordPress Dashboard widget content.
 */
function bbpa_render_dashboard_widget(): void
{
    $payload = bbpa_get_dashboard_widget_payload();
    $kpis = isset($payload['kpis']) && is_array($payload['kpis']) ? $payload['kpis'] : [];
    $range = isset($payload['range']) && is_array($payload['range']) ? $payload['range'] : [];
    $plugin_label = bbpa_get_plugin_label();

    if (empty($kpis)) {
        echo '<p>' . esc_html(sprintf(
            /* translators: %s: Resolved plugin label shown in the WordPress admin. */
            __('%s data is not available for this period.', 'bimbeau-privacy-analytics'),
            $plugin_label
        )) . '</p>';

        if (bbpa_is_dashboard_page_available()) {
            $dashboard_url = admin_url('admin.php?page=' . BBPA_SLUG);
            echo '<p><a href="' . esc_url($dashboard_url) . '">' . esc_html(sprintf(
                /* translators: %s: Resolved plugin label shown in the WordPress admin. */
                __('View %s dashboard', 'bimbeau-privacy-analytics'),
                $plugin_label
            )) . '</a></p>';
        }

        return;
    }

    $settings = function_exists('bbpa_get_settings') ? bbpa_get_settings() : [];
    $hidden_by_policy = apply_filters('bbpa_user_hidden_panels', [], $settings);
    $hidden_by_policy = is_array($hidden_by_policy) ? $hidden_by_policy : [];
    $is_visitors_enabled = !in_array('visitors', $hidden_by_policy, true);
    $is_top_pages_enabled = !in_array('top-pages', $hidden_by_policy, true);
    $is_referrers_enabled = !in_array('referrers', $hidden_by_policy, true);

    $visits = isset($kpis['visits']) ? (int) $kpis['visits'] : 0;
    $visitor_counts = $is_visitors_enabled
        ? bbpa_get_dashboard_widget_visitor_counts($range)
        : ['visitors' => null, 'robots' => 0, 'previous_visitors' => null];
    $page_views = isset($kpis['pageViews']) ? (int) $kpis['pageViews'] : 0;
    $unique_referrers = isset($kpis['uniqueReferrers']) ? (int) $kpis['uniqueReferrers'] : 0;

    $start = isset($range['start']) ? sanitize_text_field((string) $range['start']) : '';
    $end = isset($range['end']) ? sanitize_text_field((string) $range['end']) : '';

    if ($start !== '' && $end !== '') {
        $period_label = sprintf(
            /* translators: 1: Start date, 2: End date for the selected reporting period. */
            __('Period: %1$s to %2$s', 'bimbeau-privacy-analytics'),
            bbpa_format_dashboard_widget_date($start),
            bbpa_format_dashboard_widget_date($end)
        );
    } else {
        $period_label = __('Period: last 30 days', 'bimbeau-privacy-analytics');
    }

    echo '<p class="bbpa-widget__period">' . esc_html($period_label) . '</p>';
    if (!$is_visitors_enabled && !$is_top_pages_enabled && !$is_referrers_enabled) {
        echo '<p>' . esc_html__('Enable at least one analytics panel to display KPI values in this widget.', 'bimbeau-privacy-analytics') . '</p>';
    } else {
        if ($is_visitors_enabled) {
            // Same human visitors as the Visitors card of the plugin dashboard; visits only when they are unavailable.
            $has_visitors = $visitor_counts['visitors'] !== null;
            echo '<p class="bbpa-widget__figure"><strong class="bbpa-widget__number">'
                . esc_html(number_format_i18n($has_visitors ? (int) $visitor_counts['visitors'] : $visits))
                . '</strong> <span class="bbpa-widget__label">'
                . ($has_visitors ? esc_html__('Visitors', 'bimbeau-privacy-analytics') : esc_html__('Visits', 'bimbeau-privacy-analytics'))
                . '</span></p>';
            if ($has_visitors) {
                bbpa_render_dashboard_widget_change((int) $visitor_counts['visitors'], $visitor_counts['previous_visitors']);
                bbpa_render_dashboard_widget_curve(bbpa_get_dashboard_widget_daily_visitors($range));
            }
        }

        $lines = [];
        if ($is_visitors_enabled && $visitor_counts['robots'] > 0) {
            $lines[] = bbpa_format_dashboard_widget_kpi(__('Robots excluded', 'bimbeau-privacy-analytics'), (int) $visitor_counts['robots']);
        }
        if ($is_top_pages_enabled) {
            $lines[] = bbpa_format_dashboard_widget_kpi(__('Page views', 'bimbeau-privacy-analytics'), $page_views);
        }
        if ($is_referrers_enabled) {
            $lines[] = bbpa_format_dashboard_widget_kpi(__('Referrers', 'bimbeau-privacy-analytics'), $unique_referrers);
        }
        if ($lines) {
            echo '<ul class="bbpa-widget__list"><li>' . implode('</li><li>', $lines) . '</li></ul>';
        }
    }

    if (bbpa_is_dashboard_page_available()) {
        $dashboard_url = admin_url('admin.php?page=' . BBPA_SLUG);
        echo '<p><a href="' . esc_url($dashboard_url) . '">' . esc_html(sprintf(
            /* translators: %s: Resolved plugin label shown in the WordPress admin. */
            __('View %s dashboard', 'bimbeau-privacy-analytics'),
            $plugin_label
        )) . '</a></p>';
    }
}
