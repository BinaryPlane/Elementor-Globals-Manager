<?php
if (!defined('ABSPATH')) exit;

/** The four parts of the kit this plugin edits. Everything else in the kit is left alone. */
const BINARYPLANE_GM_FONT_GROUPS  = ['system_typography', 'custom_typography'];
const BINARYPLANE_GM_COLOR_GROUPS = ['system_colors', 'custom_colors'];

/** Elementor's optional breakpoints. Not shown in the table, but exported and imported. */
const BINARYPLANE_GM_EXTRA_BREAKPOINTS = ['widescreen', 'laptop', 'tablet_extra', 'mobile_extra'];

/** The screens this site uses, biggest first: desktop, tablet, mobile and the optional ones switched on in Elementor. */
function binaryplane_gm_screens() {
    $all = [ // short name for CSS classes, label, icon
        'widescreen'   => ['wide', 'Widescreen', 'slides'],
        'desktop'      => ['desk', 'Desktop', 'desktop'],
        'laptop'       => ['lap', 'Laptop', 'laptop'],
        'tablet_extra' => ['tabx', 'Tablet landscape', 'tablet bnp-turned'],
        'tablet'       => ['tab', 'Tablet', 'tablet'],
        'mobile_extra' => ['mobx', 'Mobile landscape', 'smartphone bnp-turned'],
        'mobile'       => ['mob', 'Mobile', 'smartphone'],
    ];
    $active  = \Elementor\Plugin::$instance->breakpoints->get_active_breakpoints();
    $screens = [];
    foreach ($all as $bp => list($cls, $label, $icon)) {
        $extra = in_array($bp, BINARYPLANE_GM_EXTRA_BREAKPOINTS, true);
        if ($extra && !isset($active[$bp])) continue;
        $size = isset($active[$bp]) ? ($bp === 'widescreen' ? 'From ' : 'Up to ') . $active[$bp]->get_value() . 'px' : '';
        $screens[] = ['bp' => $bp, 'cls' => $cls, 'label' => $label, 'icon' => 'dashicons-' . $icon, 'size' => $size, 'extra' => $extra];
    }
    return $screens;
}

function binaryplane_gm_elementor_ready() {
    return class_exists('\Elementor\Plugin') && !empty(\Elementor\Plugin::$instance->documents);
}

/**
 * Turn a stored value into what the user sees, e.g. ['size' => 16, 'unit' => 'px'] → "16px".
 * Elementor's "custom" unit means the size already holds the full CSS value.
 */
function binaryplane_gm_format_value($value) {
    if (is_array($value)) {
        $size = $value['size'] ?? '';
        $unit = $value['unit'] ?? '';
        if ($size === '' || $size === null || is_array($size)) return '—';
        return $size . ($unit === 'custom' ? '' : $unit);
    }
    return ($value !== '' && $value !== null) ? $value : '—';
}

/** ID of the active kit, or 0 when Elementor is off or the kit is missing or trashed. */
function binaryplane_gm_get_kit_id() {
    if (!binaryplane_gm_elementor_ready()) return 0;

    $kit_id = (int) get_option('elementor_active_kit');
    $post   = $kit_id ? get_post($kit_id) : null;
    if (!$post || $post->post_type !== 'elementor_library' || $post->post_status === 'trash') return 0;

    return $kit_id;
}

/**
 * Kit settings, including Elementor's default styles where the site has never saved its own.
 */
function binaryplane_gm_get_kit_settings() {
    $kit_id = binaryplane_gm_get_kit_id();
    if (!$kit_id) return [];
    return binaryplane_gm_with_defaults(binaryplane_gm_read_settings($kit_id), $kit_id);
}

function binaryplane_gm_read_settings($post_id) {
    $settings = get_metadata('post', $post_id, '_elementor_page_settings', true);
    return is_array($settings) ? $settings : [];
}

function binaryplane_gm_with_defaults(array $settings, $kit_id) {
    $kit = null;
    foreach (['system_typography', 'system_colors'] as $group) {
        if (isset($settings[$group])) continue;
        $kit      = $kit ?: \Elementor\Plugin::$instance->documents->get($kit_id);
        $defaults = $kit ? $kit->get_settings($group) : [];
        if (is_array($defaults) && $defaults) $settings[$group] = $defaults;
    }
    return $settings;
}

function binaryplane_gm_get_items($settings, array $groups) {
    $items = [];
    foreach ($groups as $group) {
        foreach ((array) ($settings[$group] ?? []) as $item) {
            if (is_array($item)) $items[] = $item;
        }
    }
    return $items;
}

function binaryplane_gm_get_fonts($settings) {
    return binaryplane_gm_get_items($settings, BINARYPLANE_GM_FONT_GROUPS);
}

function binaryplane_gm_get_colors($settings) {
    return binaryplane_gm_get_items($settings, BINARYPLANE_GM_COLOR_GROUPS);
}

/**
 * Extra values that an add-on keeps with each font or color, e.g. a color for dark mode or italic on tablets.
 * They are saved, undone, copied, exported and imported together with the font or color itself.
 *
 * @param string $type 'font' or 'color'
 * @return array [field => [
 *     'key'   => name in the kit item,
 *     'label' => name for the History panel, the export file and a column of its own,
 *     'hint'  => tooltip of that column,
 *     // Only for values of one screen. They get no column, but a small screen icon beside the normal value:
 *     'for'   => field it stands in for: family, style, transform, decoration, or value for a color,
 *     'bp'    => screen, as in binaryplane_gm_screens(),
 * ]]
 */
function binaryplane_gm_extra_fields($type) {
    return (array) apply_filters('binaryplane_gm_extra_fields', [], $type);
}

/** Run $callback on the item with this ID. Returns whether one was found. */
function binaryplane_gm_edit_item(array &$settings, array $groups, $id, callable $callback) {
    $found = false;
    foreach ($groups as $group) {
        if (empty($settings[$group]) || !is_array($settings[$group])) continue;
        foreach ($settings[$group] as &$item) {
            if (!is_array($item) || (string) ($item['_id'] ?? '') !== $id) continue;
            $callback($item);
            $found = true;
        }
        unset($item);
    }
    return $found;
}

/**
 * Map our internal field name + breakpoint to the Elementor meta key.
 */
function binaryplane_gm_get_elementor_key($field, $bp) {
    $map = [
        'size'           => 'typography_font_size',
        'weight'         => 'typography_font_weight',
        'line_height'    => 'typography_line_height',
        'letter_spacing' => 'typography_letter_spacing',
        'word_spacing'   => 'typography_word_spacing',
        'family'         => 'typography_font_family',
        'style'          => 'typography_font_style',
        'transform'      => 'typography_text_transform',
        'decoration'     => 'typography_text_decoration',
    ];

    $base = $map[$field] ?? '';
    if (!$base) return '';

    // These fields have no breakpoint variants. Neither has weight in Elementor itself: see frontend.php
    if (in_array($field, ['family', 'style', 'transform', 'decoration'], true)) return $base;
    if ($bp === '' || $bp === 'desktop') return $base;
    if (!in_array($bp, array_merge(['tablet', 'mobile'], BINARYPLANE_GM_EXTRA_BREAKPOINTS), true)) return '';

    return $base . '_' . $bp;
}

/**
 * Change the active kit the way Elementor does — mirrors Kit::add_repeater_row().
 *
 * $change receives the settings by reference and may return a WP_Error to cancel. It runs once
 * on the published kit and once on the current user's autosave, if there is one, so unsaved
 * work in Elementor's Site Settings is updated and never replaced.
 *
 * @param string $action Name for the history (see history.php), or '' to leave it out.
 * @return mixed Whatever $change returned for the published kit, or a WP_Error.
 */
function binaryplane_gm_update_kit(callable $change, $action = '') {
    $kit_id = binaryplane_gm_get_kit_id();
    if (!$kit_id) {
        return new WP_Error('no_kit', 'No active Elementor kit. Check that Elementor is active and has Site Settings.');
    }

    $manager = \Elementor\Core\Settings\Manager::get_settings_managers('page');

    $apply = function ($post_id, array $stored) use ($change, $manager, $kit_id) {
        $before = binaryplane_gm_with_defaults($stored, $kit_id);
        $after  = $before;
        $result = $change($after);
        if (is_wp_error($result)) return $result;

        // Do not write Elementor's defaults into the kit unless they were edited.
        foreach (array_diff_key($before, $stored) as $group => $defaults) {
            if (isset($after[$group]) && $after[$group] === $defaults) unset($after[$group]);
        }

        $manager->save_settings($after, $post_id);
        return $result;
    };

    $stored = binaryplane_gm_read_settings($kit_id);
    $result = $apply($kit_id, $stored);
    if (is_wp_error($result)) return $result;

    if ($action !== '') {
        // Read back what Elementor stored, so that an undo can tell whether it was changed since
        binaryplane_gm_history_add($action, $kit_id, binaryplane_gm_with_defaults($stored, $kit_id), binaryplane_gm_with_defaults(binaryplane_gm_read_settings($kit_id), $kit_id));
    }

    $documents = \Elementor\Plugin::$instance->documents;
    $kit       = $documents->get($kit_id);
    $autosave  = $kit ? $kit->get_autosave() : null;
    if ($autosave) {
        $draft = binaryplane_gm_read_settings($autosave->get_id());
        if ($draft) $apply($autosave->get_id(), $draft);
    }

    // Refresh Elementor's document cache and drop the compiled CSS
    $documents->get($kit_id, false);
    \Elementor\Plugin::$instance->files_manager->clear_cache();

    return $result;
}

/** Text from a request or file: null when it is not plain text or a number. */
function binaryplane_gm_text($value) {
    if ($value === null) return '';
    if (!is_scalar($value)) return null;
    $value = sanitize_text_field((string) $value);
    return $value === '—' ? '' : $value;
}

/** A CSS function call that cannot break out of its declaration, e.g. clamp(1rem, 2vw, 3rem). */
function binaryplane_gm_is_css_function($value, $names) {
    return preg_match('/^(?:' . $names . ')\([\w\s.,%+*\/()#-]*\)$/i', $value)
        && substr_count($value, '(') === substr_count($value, ')');
}

/** A safe CSS color, '' for empty, or null when it is not a color. */
function binaryplane_gm_parse_color($raw) {
    $value = binaryplane_gm_text($raw);
    if ($value === null || $value === '') return $value;

    if (preg_match('/^#(?:[0-9a-f]{3,4}|[0-9a-f]{6}|[0-9a-f]{8})$/i', $value)) return $value;
    if (preg_match('/^[a-z]+$/i', $value)) return $value; // named color
    if (binaryplane_gm_is_css_function($value, 'rgba?|hsla?|hwb|lab|lch|oklab|oklch|color|color-mix|var')) return $value;

    return null;
}

/**
 * Parse a user-typed value (e.g. "18px") back into Elementor's storage format.
 * Array fields: size, line_height, letter_spacing, word_spacing → ['unit'=>'px', 'size'=>n, 'sizes'=>[]]
 * String fields: weight, family, style, transform, decoration → plain string
 *
 * Anything Elementor has no unit for (unitless line height, clamp(), 3ch) is stored with its
 * "custom" unit, exactly as when typed in Elementor itself. Returns null when not valid.
 */
function binaryplane_gm_parse_value($field, $raw) {
    $value = binaryplane_gm_text($raw);
    if ($value === null) return null;

    $native_units = [
        'size'           => ['px', 'em', 'rem', 'vw'],
        'line_height'    => ['px', 'em', 'rem'],
        'letter_spacing' => ['px', 'em', 'rem'],
        'word_spacing'   => ['px', 'em', 'rem'],
    ];

    if (!isset($native_units[$field])) {
        if ($value === '') return '';
        $keywords = [
            'weight'     => '\d{1,4}|normal|bold|bolder|lighter',
            'style'      => 'normal|italic|oblique',
            'transform'  => 'none|capitalize|uppercase|lowercase',
            'decoration' => 'none|underline|overline|line-through',
            'family'     => '[^{}<>;"\\\\]+',
        ];
        $ok = isset($keywords[$field])
            && (preg_match('/^(?:' . $keywords[$field] . ')$/iu', $value) || binaryplane_gm_is_css_function($value, 'var'));
        return $ok ? $value : null;
    }

    $dimension = function ($size, $unit) {
        return ['unit' => $unit, 'size' => $size, 'sizes' => []];
    };

    if ($value === '') return $dimension('', 'px');

    if (preg_match('/^(-?(?:\d+(?:\.\d*)?|\.\d+))\s*([a-z]*|%)$/i', $value, $m)) {
        $unit = strtolower($m[2]);
        if ($unit === '') {
            return $field === 'line_height' ? $dimension($m[1], 'custom') : $dimension((float) $m[1], 'px');
        }
        if (in_array($unit, $native_units[$field], true)) return $dimension((float) $m[1], $unit);
        if (preg_match('/^(?:%|vw|vh|vmin|vmax|[sld]v[wh]|ch|ex|cap|ic|lh|rlh|pt|pc|cm|mm|in|q|cq[whib]|cqmin|cqmax)$/', $unit)) {
            return $dimension($m[1] . $unit, 'custom');
        }
        return null;
    }

    if (in_array(strtolower($value), ['normal', 'inherit', 'initial', 'unset'], true)
        || binaryplane_gm_is_css_function($value, 'clamp|calc|min|max|var')) {
        return $dimension($value, 'custom');
    }

    return null;
}

/** New item ID. Starts with a letter so spreadsheets never read it as a number. */
function binaryplane_gm_new_id() {
    return 'abcdf'[wp_rand(0, 4)] . substr(md5(uniqid('', true)), 0, 6);
}
