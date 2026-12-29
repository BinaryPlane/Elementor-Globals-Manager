<?php
if (!defined('ABSPATH')) exit;

/** Largest import file accepted, in bytes. A kit with 100 fonts exports to well under 200 KB. */
const BINARYPLANE_GM_MAX_IMPORT = 2097152;

add_action('wp_ajax_binaryplane_gm_import_globals', function () {
    binaryplane_gm_guard_ajax();

    // phpcs:ignore WordPress.Security.NonceVerification.Missing, WordPress.Security.ValidatedSanitizedInput.InputNotSanitized -- Nonce checked above; file text, each value is validated below.
    $raw    = isset($_POST['content']) && is_string($_POST['content']) ? wp_unslash($_POST['content']) : '';
    $format = binaryplane_gm_post_text('format');

    if (strlen($raw) > BINARYPLANE_GM_MAX_IMPORT) wp_send_json_error('This file is too large. The limit is 2 MB.');

    $raw = trim(preg_replace('/^\xEF\xBB\xBF/', '', wp_check_invalid_utf8($raw)));
    if ($raw === '') wp_send_json_error('Empty file content.');

    /* ── Parse to a normalised array ── */
    $data = $format === 'csv' ? binaryplane_gm_import_parse_csv($raw) : binaryplane_gm_import_parse_json($raw);
    if (is_wp_error($data)) wp_send_json_error($data->get_error_message());

    $counts = binaryplane_gm_update_kit(function (array &$settings) use ($data) {
        $counts = ['fonts' => 0, 'colors' => 0, 'skipped' => 0];

        foreach (['fonts' => BINARYPLANE_GM_FONT_GROUPS, 'colors' => BINARYPLANE_GM_COLOR_GROUPS] as $list => $groups) {
            foreach ($data[$list] as $record) {
                $id    = (string) binaryplane_gm_text($record['id'] ?? '');
                $apply = function (array &$item) use ($list, $record, &$counts) {
                    $counts['skipped'] += $list === 'fonts'
                        ? binaryplane_gm_apply_font_to_item($record, $item)
                        : binaryplane_gm_apply_color_to_item($record, $item);
                };

                if ($id === '') { $counts['skipped']++; continue; }

                if (!binaryplane_gm_edit_item($settings, $groups, $id, $apply)) {
                    // New item. Its ID becomes part of a CSS variable name.
                    if (!preg_match('/^[A-Za-z0-9_-]{1,64}$/', $id)) { $counts['skipped']++; continue; }

                    $new = ['_id' => $id, 'title' => $id];
                    if ($list === 'colors') $new['color'] = '';
                    $apply($new);
                    $settings[$groups[1]]   = (array) ($settings[$groups[1]] ?? []);
                    $settings[$groups[1]][] = $new;
                }
                $counts[$list]++;
            }
        }

        if (!$counts['fonts'] && !$counts['colors']) {
            return new WP_Error('empty', 'Nothing was imported: no item in this file has a usable ID.');
        }
        return $counts;
    }, 'import');

    if (is_wp_error($counts)) wp_send_json_error($counts->get_error_message());

    $message = sprintf(
        'Imported %d font style%s and %d color%s.',
        $counts['fonts'],  $counts['fonts']  !== 1 ? 's' : '',
        $counts['colors'], $counts['colors'] !== 1 ? 's' : ''
    );
    if ($counts['skipped']) {
        $message .= sprintf(' Skipped %d invalid value%s.', $counts['skipped'], $counts['skipped'] !== 1 ? 's' : '');
    }

    wp_send_json_success(['message' => $message, 'counts' => $counts]);
});

/* ──────────────────────────────────────────────────
   PARSERS
────────────────────────────────────────────────── */

function binaryplane_gm_import_parse_json($raw) {
    $data = json_decode($raw, true);
    if (!is_array($data)) return new WP_Error('parse', 'Invalid JSON file.');

    $type = $data['bnp_type'] ?? 'all';
    $out  = ['fonts' => [], 'colors' => []];

    foreach (['fonts' => 'colors', 'colors' => 'fonts'] as $list => $other) {
        if ($type === $other || !isset($data[$list]) || !is_array($data[$list])) continue;
        foreach ($data[$list] as $record) {
            if (is_array($record) && isset($record['id'])) $out[$list][] = $record;
        }
    }

    if (!$out['fonts'] && !$out['colors']) {
        return new WP_Error('empty', 'No importable data found in this file.');
    }

    return $out;
}

function binaryplane_gm_import_parse_csv($raw) {
    // Spreadsheets in many countries save with semicolons or tabs
    $delimiter = preg_match('/^"?Name"?([,;\t])/m', $raw, $m) ? $m[1] : ',';

    // A stream lets PHP handle line breaks inside quoted cells
    $stream = fopen('php://temp', 'r+'); // phpcs:ignore WordPress.WP.AlternativeFunctions.file_system_operations_fopen -- In-memory stream, not a file.
    fwrite($stream, str_replace(["\r\n", "\r"], "\n", $raw)); // phpcs:ignore WordPress.WP.AlternativeFunctions.file_system_operations_fwrite
    rewind($stream);

    $out     = ['fonts' => [], 'colors' => []];
    $columns = binaryplane_gm_csv_font_columns(BINARYPLANE_GM_EXTRA_BREAKPOINTS);
    $current = null; // 'fonts' or 'colors'
    $headers = [];

    while (($row = fgetcsv($stream, 0, $delimiter, '"', '')) !== false) {
        $row = array_map(function ($cell) {
            return preg_replace('/^\'(?=\'*[=+\-@\t\r])/', '', trim((string) $cell));
        }, $row);
        if (implode('', $row) === '') continue;

        // Section markers
        if (preg_match('/^bnp_type:(fonts|colors)$/', $row[0], $m)) {
            $current = $m[1];
            $headers = [];
            continue;
        }
        if (!$current) continue;

        // Header row
        if (!$headers) { $headers = $row; continue; }

        $count  = count($headers);
        $record = array_combine($headers, array_slice(array_pad($row, $count, ''), 0, $count));

        if ($current === 'colors') {
            $color = [
                'id'    => $record['ID']        ?? '',
                'label' => $record['Name']      ?? '',
                'value' => $record['Hex Value'] ?? '',
            ];
            foreach (binaryplane_gm_extra_fields('color') as $field => $extra) {
                if (isset($record[$extra['label']])) $color[$field] = $record[$extra['label']];
            }
            $out['colors'][] = $color;
            continue;
        }

        $font = [];
        foreach ($columns as $heading => [$bp, $field]) {
            if (!isset($record[$heading])) continue;
            if ($bp === '') $font[$field] = $record[$heading]; else $font[$bp][$field] = $record[$heading];
        }
        $out['fonts'][] = $font;
    }
    fclose($stream); // phpcs:ignore WordPress.WP.AlternativeFunctions.file_system_operations_fclose

    if (!$out['fonts'] && !$out['colors']) {
        return new WP_Error('empty', 'No importable data found. Make sure you\'re using a file exported by this plugin.');
    }

    return $out;
}

/* ──────────────────────────────────────────────────
   HELPERS: write a record onto a kit item.

   The file wins: a blank value in the file clears the value in the kit, and a value or
   column the file does not have is left alone. Both return the number of invalid values.
────────────────────────────────────────────────── */

function binaryplane_gm_apply_color_to_item(array $color, array &$item) {
    $label = binaryplane_gm_text($color['label'] ?? '');
    if ($label) $item['title'] = $label;

    $value = binaryplane_gm_parse_color($color['value'] ?? '');
    if ($value) $item['color'] = $value;
    $skipped = $value === null ? 1 : 0;

    foreach (binaryplane_gm_extra_fields('color') as $field => $extra) {
        if (!array_key_exists($field, $color)) continue;
        $value = binaryplane_gm_parse_color($color[$field]);
        if ($value === null)   $skipped++;
        elseif ($value === '') unset($item[$extra['key']]);
        else                   $item[$extra['key']] = $value;
    }
    return $skipped;
}

function binaryplane_gm_apply_font_to_item(array $font, array &$item) {
    $label = binaryplane_gm_text($font['label'] ?? '');
    if ($label) $item['title'] = $label;

    // Elementor only outputs a font's CSS variables when this flag is present
    if (empty($item['typography_typography'])) $item['typography_typography'] = 'custom';

    $skipped = 0;
    $set     = function ($field, $bp, $raw, $key = '') use (&$item, &$skipped) {
        $key   = $key ?: binaryplane_gm_get_elementor_key($field, $bp);
        $value = binaryplane_gm_parse_value($field, $raw);
        if ($value === null) {
            $skipped++;
        } elseif ($value === '' || (is_array($value) && $value['size'] === '')) {
            unset($item[$key]);
        } else {
            $item[$key] = $value;
        }
    };

    foreach (['family', 'style', 'transform', 'decoration'] as $field) {
        if (array_key_exists($field, $font)) $set($field, '', $font[$field]);
    }
    foreach (binaryplane_gm_extra_fields('font') as $field => $extra) {
        if (array_key_exists($field, $font)) $set($extra['for'] ?? $field, '', $font[$field], $extra['key']);
    }

    foreach (array_merge(['desktop', 'tablet', 'mobile'], BINARYPLANE_GM_EXTRA_BREAKPOINTS) as $bp) {
        if (!isset($font[$bp]) || !is_array($font[$bp])) continue;
        foreach (['size', 'weight', 'line_height', 'letter_spacing', 'word_spacing'] as $field) {
            if (array_key_exists($field, $font[$bp])) $set($field, $bp, $font[$bp][$field]);
        }
    }

    return $skipped;
}
