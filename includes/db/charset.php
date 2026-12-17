<?php

if ( ! defined( 'ABSPATH' ) ) {
    exit;
}

/**
 * Character set safety for writes into the plugin tables.
 *
 * Plugin tables are created with the connection character set (`$wpdb->get_charset_collate()`). On a site whose
 * `DB_CHARSET` is `utf8mb3` (often left behind by a migration), those tables cannot store characters outside the
 * Basic Multilingual Plane (emoji, country flags). wpdb then refuses the whole query: `insert()` returns false and
 * `query()` fails with "Could not perform query because it contains invalid data", so the row is lost.
 *
 * The helpers below drop those characters from the values written into a table that cannot hold them, and keep a
 * small persistent record of storage failures so that a lost write never goes unnoticed on a production site where
 * WP_DEBUG_LOG is off.
 */

if (!defined('BBPA_STORAGE_WRITE_FAILURES_OPTION')) {
    define('BBPA_STORAGE_WRITE_FAILURES_OPTION', 'bbpa_storage_write_failures');
}

/**
 * Tell whether a column can store 4-byte UTF-8 characters.
 *
 * Uses the public wpdb::get_col_charset(), which reads the column list once per table and request and reports
 * utf8mb3 columns as "utf8". Unknown character sets (wpdb error, missing table or column, non-text column) return
 * true so that the value is left untouched: wpdb keeps its own checks in that case.
 *
 * @param string $table  Full table name (with prefix).
 * @param string $column Column name.
 */
function bbpa_db_column_supports_4byte_chars(string $table, string $column): bool
{
    global $wpdb;

    $table = trim($table);
    $column = trim($column);
    if ($table === '' || $column === '' || !is_object($wpdb) || !is_callable([$wpdb, 'get_col_charset'])) {
        return true;
    }

    $charset = $wpdb->get_col_charset($table, $column);
    if (!is_string($charset) || $charset === '') {
        return true;
    }

    // Only these two lose 4-byte characters.
    return !in_array(strtolower($charset), ['utf8', 'utf8mb3'], true);
}

/**
 * Remove characters outside the Basic Multilingual Plane (4-byte UTF-8 sequences) from a string.
 */
function bbpa_strip_4byte_chars(string $value): string
{
    if ($value === '' || !preg_match('/[\xF0-\xF7]/', $value)) {
        return $value;
    }

    $stripped = preg_replace('/[\x{10000}-\x{10FFFF}]/u', '', $value);
    if (is_string($stripped)) {
        return $stripped;
    }

    // Invalid UTF-8: drop every 4-byte lead sequence byte by byte.
    $stripped = preg_replace('/[\xF0-\xF7][\x80-\xBF]{0,3}/', '', $value);

    return is_string($stripped) ? $stripped : '';
}

/**
 * Make a value storable in a column: strings lose their 4-byte characters when the column cannot hold them.
 *
 * @param string $table  Full table name (with prefix).
 * @param string $column Column name.
 * @param mixed  $value  Value about to be written.
 * @return mixed
 */
function bbpa_db_fit_value_to_column(string $table, string $column, $value)
{
    if (!is_string($value) || bbpa_db_column_supports_4byte_chars($table, $column)) {
        return $value;
    }

    return bbpa_strip_4byte_chars($value);
}

/**
 * Apply bbpa_db_fit_value_to_column() to every value of a row keyed by column name.
 *
 * @param string               $table Full table name (with prefix).
 * @param array<string, mixed> $row   Column => value about to be written.
 * @return array<string, mixed>
 */
function bbpa_db_fit_row_to_table(string $table, array $row): array
{
    foreach ($row as $column => $value) {
        if (is_string($value) && is_string($column)) {
            $row[$column] = bbpa_db_fit_value_to_column($table, $column, $value);
        }
    }

    return $row;
}

/**
 * Record a failed write into a plugin table.
 *
 * The failure is logged through BBPA_Logger (visible with WP_DEBUG_LOG) and counted in the
 * `bbpa_storage_write_failures` option, which keeps the total, the first and last failure times and the last
 * database error per table. Nothing else is stored: no visitor data.
 *
 * @param string $table   Full table name (with prefix).
 * @param string $error   Database error reported by wpdb.
 * @param string $channel Logger channel.
 */
function bbpa_record_storage_write_failure(string $table, string $error, string $channel = 'Storage'): void
{
    global $wpdb;

    $suffix = $table;
    if (is_object($wpdb) && isset($wpdb->prefix) && $wpdb->prefix !== '' && strpos($table, (string) $wpdb->prefix) === 0) {
        $suffix = substr($table, strlen((string) $wpdb->prefix));
    }
    $suffix = sanitize_key($suffix);
    $error = function_exists('mb_substr') ? mb_substr(sanitize_text_field($error), 0, 255) : substr(sanitize_text_field($error), 0, 255);

    if (class_exists('BBPA_Logger')) {
        BBPA_Logger::channel($channel)->warning('Plugin table write failed.', [
            'table' => $suffix,
            'db_error' => $error,
        ]);
    }

    $record = get_option(BBPA_STORAGE_WRITE_FAILURES_OPTION, []);
    if (!is_array($record)) {
        $record = [];
    }

    $now = gmdate('Y-m-d H:i:s');
    $entry = isset($record[$suffix]) && is_array($record[$suffix]) ? $record[$suffix] : [];
    $record[$suffix] = [
        'count' => (int) ($entry['count'] ?? 0) + 1,
        'first_at' => (string) ($entry['first_at'] ?? $now),
        'last_at' => $now,
        'last_error' => $error,
    ];

    update_option(BBPA_STORAGE_WRITE_FAILURES_OPTION, $record, false);
}
