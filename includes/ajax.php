<?php
if (!defined('ABSPATH')) exit;

/** Every AJAX action starts here: valid nonce and an administrator, or the request ends. */
function binaryplane_gm_guard_ajax() {
    check_ajax_referer('binaryplane_gm_save_globals', 'nonce');
    if (!current_user_can('manage_options')) wp_send_json_error('Unauthorized', 403);
}

/** Read a plain-text field from the request. Nonce is checked in binaryplane_gm_guard_ajax(). */
function binaryplane_gm_post_text($key) {
    // phpcs:ignore WordPress.Security.NonceVerification.Missing
    return isset($_POST[$key]) && is_string($_POST[$key]) ? sanitize_text_field(wp_unslash($_POST[$key])) : '';
}

/** The two groups for 'font' or 'color', or an error response. */
function binaryplane_gm_groups_for($type) {
    if ($type === 'font')  return BINARYPLANE_GM_FONT_GROUPS;
    if ($type === 'color') return BINARYPLANE_GM_COLOR_GROUPS;
    wp_send_json_error('Invalid request.');
}

/** Finish a request from a kit update result. */
function binaryplane_gm_send_result($result, $data) {
    if (is_wp_error($result)) wp_send_json_error($result->get_error_message());
    wp_send_json_success($data);
}

/* ── Save edited cells ── */
add_action('wp_ajax_binaryplane_gm_save_globals', function () {
    binaryplane_gm_guard_ajax();

    // phpcs:ignore WordPress.Security.NonceVerification.Missing, WordPress.Security.ValidatedSanitizedInput.InputNotSanitized -- Nonce checked above; JSON, each value is validated below.
    $changes = isset($_POST['changes']) && is_string($_POST['changes']) ? json_decode(wp_unslash($_POST['changes']), true) : null;
    if (!is_array($changes)) wp_send_json_error('Invalid payload');

    /* ── Validate first, so the same clean list is applied to the kit and its draft ── */
    $edits    = [];
    $rejected = [];

    foreach (['fonts' => 'font', 'colors' => 'color'] as $list => $type) {
        if (empty($changes[$list]) || !is_array($changes[$list])) continue;

        foreach ($changes[$list] as $change) {
            if (!is_array($change)) continue;

            $id    = (string) binaryplane_gm_text($change['id'] ?? '');
            $field = sanitize_key(is_string($change['field'] ?? null) ? $change['field'] : '');
            $bp    = sanitize_key(is_string($change['bp'] ?? null) ? $change['bp'] : 'desktop');
            $raw   = $change['value'] ?? '';
            if ($id === '' || $field === '') continue;

            $extra = binaryplane_gm_extra_fields($type)[$field] ?? null;
            if ($field === 'name') {
                $key   = 'title';
                $value = binaryplane_gm_text($raw);
            } elseif ($type === 'color') {
                $key   = $extra ? $extra['key'] : ($field === 'value' ? 'color' : '');
                $value = binaryplane_gm_parse_color($raw);
            } else {
                $key   = $extra ? $extra['key'] : binaryplane_gm_get_elementor_key($field, $bp);
                $value = binaryplane_gm_parse_value($extra['for'] ?? $field, $raw);
            }

            $edit = ['type' => $type, 'id' => $id, 'field' => $field, 'bp' => $bp];
            if ($key === '' || $value === null) {
                $rejected[] = $edit;
            } else {
                $edits[] = $edit + ['key' => $key, 'value' => $value];
            }
        }
    }

    if (!$edits) {
        wp_send_json_error($rejected ? 'Nothing was saved: the highlighted values are not valid CSS.' : 'There was nothing to save.');
    }

    $missing = binaryplane_gm_update_kit(function (array &$settings) use ($edits) {
        $missing = [];
        foreach ($edits as $edit) {
            $groups = $edit['type'] === 'font' ? BINARYPLANE_GM_FONT_GROUPS : BINARYPLANE_GM_COLOR_GROUPS;
            $found  = binaryplane_gm_edit_item($settings, $groups, $edit['id'], function (array &$item) use ($edit) {
                $item[$edit['key']] = $edit['value'];
                // Elementor only outputs a font's CSS variables when this flag is present
                if ($edit['type'] === 'font' && empty($item['typography_typography'])) {
                    $item['typography_typography'] = 'custom';
                }
            });
            if (!$found) $missing[] = array_diff_key($edit, ['key' => 1, 'value' => 1]);
        }
        return $missing;
    }, 'save');

    binaryplane_gm_send_result($missing, [
        'message'  => 'Saved',
        'rejected' => $rejected,
        'missing'  => $missing,
    ]);
});

/* ── Duplicate global ── */
add_action('wp_ajax_binaryplane_gm_duplicate_global', function () {
    binaryplane_gm_guard_ajax();

    $type   = binaryplane_gm_post_text('type');
    $id     = binaryplane_gm_post_text('id');
    $groups = binaryplane_gm_groups_for($type);

    $copy = null;
    foreach (binaryplane_gm_get_items(binaryplane_gm_get_kit_settings(), $groups) as $item) {
        if ((string) ($item['_id'] ?? '') === $id) { $copy = $item; break; }
    }
    if (!$copy) wp_send_json_error('Source item not found.');

    $copy['_id']   = binaryplane_gm_new_id();
    $copy['title'] = ($copy['title'] ?? '') . ' (Copy)';

    $result = binaryplane_gm_update_kit(function (array &$settings) use ($groups, $copy) {
        $settings[$groups[1]]   = (array) ($settings[$groups[1]] ?? []);
        $settings[$groups[1]][] = $copy;
    }, 'duplicate');

    // Return normalized data so the client builds the row inline
    $normalized = $type === 'font' ? binaryplane_gm_normalize_fonts([$copy]) : binaryplane_gm_normalize_colors([$copy]);
    binaryplane_gm_send_result($result, reset($normalized));
});

/* ── Add global (font or color) ── */
add_action('wp_ajax_binaryplane_gm_add_global', function () {
    binaryplane_gm_guard_ajax();

    $type   = binaryplane_gm_post_text('type');
    $label  = binaryplane_gm_post_text('label');
    $groups = binaryplane_gm_groups_for($type);
    $new_id = binaryplane_gm_new_id();

    $item = $type === 'font'
        ? [
            '_id'                    => $new_id,
            'title'                  => $label ?: 'New Font Style',
            // Required: without this Elementor skips CSS-variable output for this item
            // and the Site Settings popover toggle renders in its inactive state.
            'typography_typography'  => 'custom',
            // Elementor's own default; prevents overlap when no size is set yet.
            'typography_line_height' => ['size' => 1.5, 'unit' => 'em'],
        ]
        : [
            '_id'   => $new_id,
            'title' => $label ?: 'New Color',
            'color' => '',
        ];

    $result = binaryplane_gm_update_kit(function (array &$settings) use ($groups, $item) {
        $settings[$groups[1]]   = (array) ($settings[$groups[1]] ?? []);
        $settings[$groups[1]][] = $item;
    }, 'add');

    $normalized = $type === 'font' ? binaryplane_gm_normalize_fonts([$item]) : binaryplane_gm_normalize_colors([$item]);
    binaryplane_gm_send_result($result, reset($normalized));
});

/* ── Delete globals: one "id", or several "ids" (JSON) in a single update ── */
add_action('wp_ajax_binaryplane_gm_delete_global', function () {
    binaryplane_gm_guard_ajax();

    $groups = binaryplane_gm_groups_for(binaryplane_gm_post_text('type'));
    $ids    = json_decode(binaryplane_gm_post_text('ids'), true);
    $ids    = is_array($ids) ? array_filter($ids, 'is_string') : [binaryplane_gm_post_text('id')];
    $ids    = array_values(array_filter($ids, 'strlen'));
    if (!$ids) wp_send_json_error('Invalid request.');

    $deleted = binaryplane_gm_update_kit(function (array &$settings) use ($groups, $ids) {
        $deleted = [];
        $keep    = [];
        foreach ((array) ($settings[$groups[1]] ?? []) as $item) {
            $id = (string) ($item['_id'] ?? '');
            if (in_array($id, $ids, true)) $deleted[] = $id; else $keep[] = $item;
        }
        if (!$deleted) {
            // Elementor never lets these go: pages and widgets fall back to them.
            return new WP_Error('not_found', "Item not found. Elementor's built-in Primary, Secondary, Text and Accent styles cannot be deleted.");
        }
        $settings[$groups[1]] = $keep;
        return $deleted;
    }, 'delete');

    binaryplane_gm_send_result($deleted, ['deleted' => $deleted]);
});
