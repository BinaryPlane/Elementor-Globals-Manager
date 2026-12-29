<?php
if (!defined('ABSPATH')) exit;

/**
 * Font weight per screen. Elementor has one weight for all screens, so weights for tablet, mobile and
 * the optional breakpoints are kept in the kit under Elementor's own naming (typography_font_weight_tablet)
 * and added here to the CSS files Elementor builds. Nothing runs on a page view that uses finished files.
 */

/** Weights that differ from the desktop one: [font ID => [breakpoint => weight]], for breakpoints in use. */
function binaryplane_gm_screen_weights($kit_id) {
    $breakpoints = array_diff(array_keys(\Elementor\Plugin::$instance->breakpoints->get_active_breakpoints()), ['desktop']);
    $weights     = [];
    foreach (binaryplane_gm_get_fonts(binaryplane_gm_read_settings($kit_id)) as $font) {
        $id = (string) ($font['_id'] ?? '');
        if (!preg_match('/^[\w-]+$/', $id)) continue;
        foreach ($breakpoints as $bp) {
            $key    = binaryplane_gm_get_elementor_key('weight', $bp);
            $weight = $key === '' ? '' : binaryplane_gm_parse_value('weight', $font[$key] ?? '');
            if ($weight) $weights[$id][$bp] = $weight;
        }
    }
    return $weights;
}

function binaryplane_gm_add_screen_rule($css, $selector, $bp, array $rule) {
    $css->get_stylesheet()->add_rules($selector, $rule, [$bp === 'widescreen' ? 'min' : 'max' => $bp]);
}

function binaryplane_gm_add_screen_weights($css) {
    if (!binaryplane_gm_elementor_ready()) return;

    $kits   = \Elementor\Plugin::$instance->kits_manager;
    $own_id = method_exists($css, 'get_post_id') ? (int) $css->get_post_id() : 0;

    // The kit's own file holds the variables
    if ($own_id && $kits->is_kit($own_id)) {
        $kit   = \Elementor\Plugin::$instance->documents->get($own_id);
        $draft = $css instanceof \Elementor\Core\Files\CSS\Post_Preview ? $kit->get_autosave() : null;
        foreach (binaryplane_gm_screen_weights($draft ? $draft->get_id() : $own_id) as $id => $weights) {
            foreach ($weights as $bp => $weight) {
                binaryplane_gm_add_screen_rule($css, $kit->get_css_wrapper_selector(), $bp, ["--e-global-typography-$id-font-weight" => $weight]);
            }
        }
        return;
    }

    // Everywhere else Elementor already asks for the variable, unless the font has no desktop weight
    $weights = binaryplane_gm_screen_weights(binaryplane_gm_get_kit_id());
    if (!$weights) return;
    foreach ((array) $css->get_stylesheet()->get_rules('all') as $selector => $rules) {
        if (!is_array($rules) || isset($rules['font-weight'])) continue;
        if (!preg_match('/--e-global-typography-([\w-]+?)-(?:font-family|font-size|line-height|letter-spacing|word-spacing)\b/', implode(' ', array_filter($rules, 'is_string')), $m)) continue;
        foreach ($weights[$m[1]] ?? [] as $bp => $weight) {
            binaryplane_gm_add_screen_rule($css, $selector, $bp, ['font-weight' => "var( --e-global-typography-{$m[1]}-font-weight )"]);
        }
    }
}
foreach (['post', 'global', 'dynamic', 'loop'] as $binaryplane_gm_css_file) {
    add_action("elementor/css-file/$binaryplane_gm_css_file/parse", 'binaryplane_gm_add_screen_weights');
}

/** Elementor's finished CSS files still hold, or still miss, these weights when the plugin is switched off or on. */
function binaryplane_gm_rebuild_css() {
    if (binaryplane_gm_elementor_ready()) \Elementor\Plugin::$instance->files_manager->clear_cache();
}
register_activation_hook(BINARYPLANE_GM_DIR . 'binaryplane-global-fonts-colors-for-elementor.php', 'binaryplane_gm_rebuild_css');
register_deactivation_hook(BINARYPLANE_GM_DIR . 'binaryplane-global-fonts-colors-for-elementor.php', 'binaryplane_gm_rebuild_css');
