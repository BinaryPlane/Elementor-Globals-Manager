<?php
/**
 * Plugin Name:       BinaryPlane Global Fonts & Colors for Elementor
 * Description:       View, edit, import and export your Elementor global fonts and colors in one table, with desktop, tablet and mobile values side by side.
 * Version:           3.2.0
 * Requires at least: 6.5
 * Requires PHP:      7.4
 * Requires Plugins:  elementor
 * Author:            BinaryPlane
 * Author URI:        https://binaryplane.com
 * License:           GPL v2 or later
 * License URI:       https://www.gnu.org/licenses/gpl-2.0.html
 * Text Domain:       binaryplane-global-fonts-colors-for-elementor
 * Elementor tested up to: 4.4.4
 */

if (!defined('ABSPATH')) exit;

define('BINARYPLANE_GM_VERSION', '3.2.0');
define('BINARYPLANE_GM_DIR', plugin_dir_path(__FILE__));
define('BINARYPLANE_GM_URL', plugin_dir_url(__FILE__));

require_once BINARYPLANE_GM_DIR . 'includes/helpers.php';
require_once BINARYPLANE_GM_DIR . 'includes/normalization.php';
require_once BINARYPLANE_GM_DIR . 'includes/frontend.php';
require_once BINARYPLANE_GM_DIR . 'includes/history.php';
require_once BINARYPLANE_GM_DIR . 'includes/export.php';
require_once BINARYPLANE_GM_DIR . 'includes/ajax.php';
require_once BINARYPLANE_GM_DIR . 'includes/import.php';
require_once BINARYPLANE_GM_DIR . 'admin/page.php';

/* ── Menu ── */
add_action('admin_menu', function () {
    add_menu_page(
        'Elementor Globals',
        'Elementor Globals',
        'manage_options',
        'bnp-elementor-globals',
        function () {
            ob_start(); // sent in one go, so that the table does not appear row by row
            binaryplane_gm_render_page();
            ob_end_flush();
        },
        // WordPress recolors an SVG given this way to match the admin color scheme
        'data:image/svg+xml;base64,' . base64_encode(file_get_contents(BINARYPLANE_GM_DIR . 'admin/menu-icon.svg')) // phpcs:ignore WordPress.WP.AlternativeFunctions.file_get_contents_file_get_contents -- A file inside this plugin.
    ); // no position: it goes below WordPress's own items
});

/* ── Show the page once it is complete: its font first, then everything up to our script at the end ── */
add_action('admin_head-toplevel_page_bnp-elementor-globals', function () {
    printf(
        '<link rel="preload" href="%s" as="font" type="font/woff2" crossorigin>' . "\n" .
        '<link rel="expect" href="#binaryplane-gm-script-js" blocking="render">' . "\n",
        esc_url(BINARYPLANE_GM_URL . 'admin/fonts/dm-sans-latin-wght-normal.woff2')
    );

    // Uploaded fonts, so that the previews are real and the script knows which weights there are
    $faces = binaryplane_gm_uploaded_font_faces();
    if ($faces) wp_print_font_faces([$faces]);
});

/* ── Footer: Elementor asks for its own rating on every screen with "elementor" in its ID ── */
add_filter('admin_footer_text', function ($text) {
    $screen = function_exists('get_current_screen') ? get_current_screen() : null;
    return $screen && $screen->id === 'toplevel_page_bnp-elementor-globals' ? '' : $text;
}, 100);

/* ── Enqueue admin assets ── */
add_action('admin_enqueue_scripts', function ($hook) {
    if ($hook !== 'toplevel_page_bnp-elementor-globals') return;

    wp_enqueue_style(
        'binaryplane-gm-style',
        BINARYPLANE_GM_URL . 'admin/style.css',
        [],
        BINARYPLANE_GM_VERSION
    );

    // Without Elementor or a kit the page only shows an explanation.
    if (!binaryplane_gm_get_kit_id()) return;

    wp_enqueue_script(
        'binaryplane-gm-script',
        BINARYPLANE_GM_URL . 'admin/script.js',
        [],
        BINARYPLANE_GM_VERSION,
        true // load in footer
    );

    wp_localize_script('binaryplane-gm-script', 'binaryplaneGlobals', [
        'ajaxUrl' => admin_url('admin-ajax.php'),
        'nonce'   => wp_create_nonce('binaryplane_gm_save_globals'),
        'fonts'   => binaryplane_gm_get_all_fonts_grouped(),
        'screens' => binaryplane_gm_screens(),
        'extras'  => ['font' => (object) binaryplane_gm_extra_fields('font'), 'color' => (object) binaryplane_gm_extra_fields('color')],
    ]);
});

/**
 * The fonts uploaded in Elementor Pro, in the form that wp_print_font_faces() takes. Pro stores finished CSS.
 * None of it is printed: only a valid weight and style and font files from this site's uploads are taken from it.
 */
function binaryplane_gm_uploaded_font_faces() {
    if (!post_type_exists('elementor_font') || !binaryplane_gm_get_kit_id()) return [];

    $uploads = set_url_scheme(trailingslashit(wp_get_upload_dir()['baseurl']));
    $faces   = [];
    foreach (get_posts(['post_type' => 'elementor_font', 'posts_per_page' => -1, 'post_status' => 'publish']) as $p) {
        $family = binaryplane_gm_parse_value('family', $p->post_title); // null for a name with a double quote, backslash, semicolon or bracket
        $css    = get_post_meta($p->ID, 'elementor_font_face', true);
        if (!$family || !is_string($css)) continue;

        preg_match_all('/@font-face\s*\{([^{}]*)\}/i', $css, $rules);
        foreach ($rules[1] as $rule) {
            $src = [];
            preg_match_all('/url\(\s*["\']?([^"\'()\s]+)/i', $rule, $urls);
            foreach ($urls[1] as $url) {
                $url = set_url_scheme(esc_url_raw(strtok($url, '?#'), ['http', 'https']));
                if (strpos($url, $uploads) === 0 && preg_match('/\.(?:woff2?|ttf|otf)$/', $url)) $src[] = $url;
            }
            if (!$src) continue;

            $faces[] = [
                'font-family' => '"' . $family . '"',
                'font-weight' => preg_match('/font-weight\s*:\s*(normal|bold|\d{1,4}(?: \d{1,4})?)\s*(?:;|$)/i', $rule, $weight) ? $weight[1] : '400',
                'font-style'  => preg_match('/font-style\s*:\s*(normal|italic|oblique)\s*(?:;|$)/i', $rule, $style) ? $style[1] : 'normal',
                'src'         => $src,
            ];
        }
    }
    return $faces;
}

/**
 * Build a grouped font list for the family picker, from Elementor's own registry:
 *  - custom  : fonts added by the site (Elementor Custom Fonts, Adobe Fonts, other plugins)
 *  - system  : common OS / web-safe fonts
 *  - google  : Google Fonts. Only these are ever previewed from Google's servers, and the
 *              list is empty when Google Fonts are switched off in Elementor's settings.
 */
function binaryplane_gm_get_all_fonts_grouped() {
    $custom = [];
    $system = [];
    $google = [];

    if (post_type_exists('elementor_font')) {
        $posts = get_posts([
            'post_type'      => 'elementor_font',
            'posts_per_page' => -1,
            'post_status'    => 'publish',
            'orderby'        => 'title',
            'order'          => 'ASC',
        ]);
        foreach ($posts as $p) {
            $custom[] = $p->post_title;
        }
    }

    if (class_exists('\Elementor\Fonts')) {
        foreach (\Elementor\Fonts::get_fonts() as $name => $type) {
            if ($type === \Elementor\Fonts::SYSTEM) {
                $system[] = (string) $name;
            } elseif (in_array($type, [\Elementor\Fonts::GOOGLE, \Elementor\Fonts::EARLYACCESS], true)) {
                $google[] = (string) $name;
            } else {
                $custom[] = (string) $name;
            }
        }
        sort($google);
    }

    // Matches Elementor's own system list
    if (empty($system)) {
        $system = ['Arial', 'Tahoma', 'Verdana', 'Helvetica', 'Times New Roman', 'Trebuchet MS', 'Georgia'];
    }

    return [
        'custom' => array_values(array_unique($custom)),
        'system' => $system,
        'google' => $google,
    ];
}
