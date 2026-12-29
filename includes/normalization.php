<?php
if (!defined('ABSPATH')) exit;

/**
 * Key for an item: its name, plus its ID when another item already uses that name.
 */
function binaryplane_gm_item_key(array $output, $title, $id) {
    $key = sanitize_title($title);
    if ($key === '') $key = $id;
    return isset($output[$key]) ? $key . '-' . $id : $key;
}

function binaryplane_gm_normalize_fonts($fonts) {
    $output = [];
    $fields = ['size', 'weight', 'line_height', 'letter_spacing', 'word_spacing'];

    foreach ($fonts as $font) {
        $id  = (string) ($font['_id'] ?? '');
        $row = [
            'id'         => $id,
            'label'      => $font['title'] ?? '',
            'family'     => $font['typography_font_family']     ?? '',
            'style'      => $font['typography_font_style']      ?? '',
            'transform'  => $font['typography_text_transform']  ?? '',
            'decoration' => $font['typography_text_decoration'] ?? '',
        ];
        foreach (binaryplane_gm_extra_fields('font') as $field => $extra) $row[$field] = $font[$extra['key']] ?? '';

        foreach (array_merge(['desktop', 'tablet', 'mobile'], BINARYPLANE_GM_EXTRA_BREAKPOINTS) as $bp) {
            $values = [];
            foreach ($fields as $field) {
                $values[$field] = binaryplane_gm_format_value($font[binaryplane_gm_get_elementor_key($field, $bp)] ?? '');
            }
            // Optional breakpoints appear only when they hold something
            $optional = in_array($bp, BINARYPLANE_GM_EXTRA_BREAKPOINTS, true);
            if (!$optional || array_diff($values, ['—'])) $row[$bp] = $values;
        }

        $output[binaryplane_gm_item_key($output, $row['label'], $id)] = $row;
    }
    return $output;
}

function binaryplane_gm_normalize_colors($colors) {
    $output = [];
    foreach ($colors as $color) {
        $id    = (string) ($color['_id'] ?? '');
        $label = $color['title'] ?? '';
        $row   = [
            'id'    => $id,
            'label' => $label,
            'value' => $color['color'] ?? '',
        ];
        foreach (binaryplane_gm_extra_fields('color') as $field => $extra) $row[$field] = $color[$extra['key']] ?? '';
        $output[binaryplane_gm_item_key($output, $label, $id)] = $row;
    }
    return $output;
}
