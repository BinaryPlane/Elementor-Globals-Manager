<?php
if (!defined('ABSPATH')) exit;

/**
 * CSV columns for font rows: heading => [breakpoint or '', field]. Shared with the importer.
 */
function binaryplane_gm_csv_font_columns(array $extra_breakpoints) {
    $columns = [
        'Name'       => ['', 'label'],
        'ID'         => ['', 'id'],
        'Family'     => ['', 'family'],
        'Style'      => ['', 'style'],
        'Transform'  => ['', 'transform'],
        'Decoration' => ['', 'decoration'],
    ];
    foreach (binaryplane_gm_extra_fields('font') as $field => $extra) $columns[$extra['label']] = ['', $field];
    $fields = [
        'Size'     => 'size',
        'Weight'   => 'weight',
        'Line-H'   => 'line_height',
        'Letter-S' => 'letter_spacing',
        'Word-S'   => 'word_spacing',
    ];
    foreach (array_merge(['desktop', 'tablet', 'mobile'], $extra_breakpoints) as $bp) {
        $heading = ucwords(str_replace('_', ' ', $bp));
        foreach ($fields as $label => $field) {
            $columns[$heading . ' ' . $label] = [$bp, $field];
        }
    }
    return $columns;
}

/**
 * Stop spreadsheets running a cell as a formula: text starting with = + - @ gets a leading
 * apostrophe, which the importer removes. Plain values such as -0.5px are left as they are.
 */
function binaryplane_gm_csv_cell($value) {
    $value = (string) $value;
    if ($value === '—') return '';
    if (preg_match('/^\'*[=+\-@\t\r]/', $value) && !preg_match('/^-?[\d.]+[a-z%]*$/i', $value)) {
        return "'" . $value;
    }
    return $value;
}

add_action('admin_init', function () {
    if (!isset($_GET['binaryplane_gm_export'])) return;
    if (!current_user_can('manage_options')) {
        wp_die('You are not allowed to export these settings.', '', ['response' => 403]);
    }
    check_admin_referer('binaryplane_gm_export');

    $format = sanitize_key(wp_unslash($_GET['binaryplane_gm_export'])) === 'csv' ? 'csv' : 'json';
    $scope  = isset($_GET['export_scope']) ? sanitize_key(wp_unslash($_GET['export_scope'])) : 'all';
    if (!in_array($scope, ['fonts', 'colors'], true)) $scope = 'all';

    if (!binaryplane_gm_get_kit_id()) {
        wp_die('There is nothing to export: no active Elementor kit was found.', '', ['back_link' => true]);
    }

    $settings = binaryplane_gm_get_kit_settings();
    $fonts    = binaryplane_gm_normalize_fonts(binaryplane_gm_get_fonts($settings));
    $colors   = binaryplane_gm_normalize_colors(binaryplane_gm_get_colors($settings));

    nocache_headers();
    send_nosniff_header();
    header('Content-Disposition: attachment; filename=elementor-' . $scope . '.' . $format);

    /* ── JSON ── */
    if ($format === 'json') {
        $payload = ['bnp_type' => $scope, 'version' => BINARYPLANE_GM_VERSION];
        if ($scope !== 'colors') $payload['fonts']  = $fonts;
        if ($scope !== 'fonts')  $payload['colors'] = $colors;

        header('Content-Type: application/json; charset=utf-8');
        echo wp_json_encode($payload, JSON_PRETTY_PRINT);
        exit;
    }

    /* ── CSV ── */
    header('Content-Type: text/csv; charset=utf-8');

    // The empty last argument turns off PHP's non-standard backslash escaping.
    $out = fopen('php://output', 'w'); // phpcs:ignore WordPress.WP.AlternativeFunctions.file_system_operations_fopen -- Download stream, not a file.
    $row = function (array $cells) use ($out) {
        fputcsv($out, array_map('binaryplane_gm_csv_cell', $cells), ',', '"', '');
    };

    echo "\xEF\xBB\xBF"; // Tells Excel the file is UTF-8

    if ($scope !== 'colors') {
        $extra = array_values(array_filter(BINARYPLANE_GM_EXTRA_BREAKPOINTS, function ($bp) use ($fonts) {
            return (bool) array_filter($fonts, function ($font) use ($bp) { return isset($font[$bp]); });
        }));
        $columns = binaryplane_gm_csv_font_columns($extra);

        $row(['bnp_type:fonts']);
        $row(array_keys($columns));
        foreach ($fonts as $font) {
            $cells = [];
            foreach ($columns as [$bp, $field]) {
                $cells[] = $bp === '' ? $font[$field] : ($font[$bp][$field] ?? '');
            }
            $row($cells);
        }
    }

    if ($scope !== 'fonts') {
        if ($scope === 'all') $row(['']); // blank separator row
        $row(['bnp_type:colors']);
        $extras = binaryplane_gm_extra_fields('color');
        $row(array_merge(['Name', 'ID', 'Hex Value'], array_column($extras, 'label')));
        foreach ($colors as $color) {
            $cells = [$color['label'], $color['id'], $color['value']];
            foreach (array_keys($extras) as $field) $cells[] = $color[$field];
            $row($cells);
        }
    }

    fclose($out); // phpcs:ignore WordPress.WP.AlternativeFunctions.file_system_operations_fclose -- Download stream, not a file.
    exit;
});
