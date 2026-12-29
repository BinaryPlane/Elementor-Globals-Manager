<?php
if (!defined('ABSPATH')) exit;

/**
 * History of saved changes, with undo and redo.
 *
 * Every save, add, copy, delete and import is stored in an option of its own
 * (binaryplane_gm_history_<id>, never autoloaded), so two people saving at the same time
 * cannot overwrite each other's record. uninstall.php removes them by the same prefix.
 *
 * Add-ons can show their own changes in the same panel:
 *  - filter binaryplane_gm_history_entries ($entries, $limit): add up to $limit entries, newest first.
 *    An entry has: id (UTC time as YmdHis + microseconds + 4 characters, used for sorting), source,
 *    tag, time, user, title, details (list of label, from, to), can ('undo', 'redo' or ''),
 *    removes (names that disappear when it is undone or redone) and undone (text or '').
 *  - filter binaryplane_gm_history_undo ($result, $source, $id, $redo): undo or redo one of them
 *    and return a message, or a WP_Error.
 */
const BINARYPLANE_GM_HISTORY_PREFIX = 'binaryplane_gm_history_';
const BINARYPLANE_GM_HISTORY_LIMIT  = 200;
const BINARYPLANE_GM_HISTORY_SHOWN  = 30; // entries in the panel, and how many "Show more" adds

/* ──────────────────────────────────────────────────
   STORAGE
────────────────────────────────────────────────── */

/** Option names of all records, newest first (the ID starts with the time). */
function binaryplane_gm_history_names() {
    global $wpdb;
    // phpcs:ignore WordPress.DB.DirectDatabaseQuery.DirectQuery, WordPress.DB.DirectDatabaseQuery.NoCaching -- WordPress has no function that lists options by prefix.
    return $wpdb->get_col($wpdb->prepare(
        "SELECT option_name FROM {$wpdb->options} WHERE option_name LIKE %s ORDER BY option_name DESC",
        $wpdb->esc_like(BINARYPLANE_GM_HISTORY_PREFIX) . '%'
    ));
}

function binaryplane_gm_history_get($id) {
    if (!preg_match('/^[0-9]{20}[a-z0-9]{4}$/', $id)) return null;
    $record = get_option(BINARYPLANE_GM_HISTORY_PREFIX . $id);
    return is_array($record) ? $record : null;
}

/** Record what an action changed in the kit. Drops the oldest records over the limit. */
function binaryplane_gm_history_add($action, $kit_id, array $before, array $after) {
    $items = binaryplane_gm_history_compare($before, $after);
    if (!$items) return;

    $now = explode(' ', microtime());
    $id  = gmdate('YmdHis', (int) $now[1]) . substr($now[0], 2, 6) . strtolower(wp_generate_password(4, false));

    add_option(BINARYPLANE_GM_HISTORY_PREFIX . $id, [
        'id'     => $id,
        'time'   => (int) $now[1],
        'user'   => wp_get_current_user()->display_name,
        'kit'    => $kit_id,
        'action' => $action,
        'items'  => $items,
        'undone' => null,
    ], '', false);

    foreach (array_slice(binaryplane_gm_history_names(), BINARYPLANE_GM_HISTORY_LIMIT) as $name) {
        delete_option($name);
    }
}

/* ──────────────────────────────────────────────────
   COMPARING
────────────────────────────────────────────────── */

/** Elementor may store the same value in more than one way, e.g. with an extra empty "sizes" list. */
function binaryplane_gm_same_value($a, $b) {
    return binaryplane_gm_format_value($a) === binaryplane_gm_format_value($b)
        || (is_scalar($a) && is_scalar($b) && (string) $a === (string) $b);
}

/** Items of one type by ID, with the group and position they are stored at. */
function binaryplane_gm_history_index(array $settings, array $groups) {
    $index = [];
    foreach ($groups as $group) {
        foreach (array_values((array) ($settings[$group] ?? [])) as $position => $item) {
            if (is_array($item) && isset($item['_id'])) {
                $index[(string) $item['_id']] = ['group' => $group, 'position' => $position, 'item' => $item];
            }
        }
    }
    return $index;
}

/** What is different: one entry per font or color that was added, deleted or edited. */
function binaryplane_gm_history_compare(array $before, array $after) {
    $items = [];
    foreach (['font' => BINARYPLANE_GM_FONT_GROUPS, 'color' => BINARYPLANE_GM_COLOR_GROUPS] as $type => $groups) {
        $old = binaryplane_gm_history_index($before, $groups);
        $new = binaryplane_gm_history_index($after, $groups);

        foreach ($old as $id => $was) {
            $base = ['type' => $type, 'id' => (string) $id, 'group' => $was['group']];
            if (!isset($new[$id])) {
                $items[] = $base + ['op' => 'deleted', 'position' => $was['position'], 'item' => $was['item']];
                continue;
            }

            $changes = [];
            foreach (array_keys($was['item'] + $new[$id]['item']) as $key) {
                // This flag only switches a font on. Taking it away again could hide other edits.
                if ($key === '_id' || $key === 'typography_typography') continue;
                $from = $was['item'][$key] ?? null;
                $to   = $new[$id]['item'][$key] ?? null;
                if (!binaryplane_gm_same_value($from, $to)) $changes[$key] = [$from, $to];
            }
            if ($changes) {
                $items[] = $base + ['op' => 'edited', 'name' => (string) ($new[$id]['item']['title'] ?? ''), 'changes' => $changes];
            }
        }

        foreach (array_diff_key($new, $old) as $id => $is) {
            $items[] = ['type' => $type, 'id' => (string) $id, 'group' => $is['group'], 'op' => 'added', 'position' => $is['position'], 'item' => $is['item']];
        }
    }
    return $items;
}

/* ──────────────────────────────────────────────────
   UNDO AND REDO
────────────────────────────────────────────────── */

/**
 * Undo or redo one record. A value is only put back if nobody changed it since.
 *
 * @return string|WP_Error Message for the panel
 */
function binaryplane_gm_history_undo($id, $redo) {
    $record = binaryplane_gm_history_get($id);
    if (!$record) return new WP_Error('gone', 'This change is no longer in the list.');
    if ($redo xor (bool) $record['undone']) {
        return new WP_Error('state', $redo ? 'This change is not undone.' : 'This change was already undone.');
    }
    if ((int) $record['kit'] !== binaryplane_gm_get_kit_id()) {
        return new WP_Error('kit', 'This change was made in another Elementor kit. Make that kit the active one first.');
    }

    $removed = null; // items as they were when they were taken out, for the next undo or redo
    $result  = binaryplane_gm_update_kit(function (array &$settings) use ($record, $redo, &$removed) {
        $count = ['done' => 0, 'already' => 0, 'skipped' => 0];
        $taken = [];

        foreach ($record['items'] as $i => $entry) {
            $groups = $entry['type'] === 'font' ? BINARYPLANE_GM_FONT_GROUPS : BINARYPLANE_GM_COLOR_GROUPS;
            $found  = binaryplane_gm_history_index($settings, $groups)[$entry['id']] ?? null;

            if ($entry['op'] === 'edited') {
                if (!$found) { $count['skipped'] += count($entry['changes']); continue; }

                binaryplane_gm_edit_item($settings, $groups, $entry['id'], function (array &$item) use ($entry, $redo, &$count) {
                    foreach ($entry['changes'] as $key => $change) {
                        list($to, $from) = $redo ? [$change[1], $change[0]] : $change;
                        $current = $item[$key] ?? null;
                        if (binaryplane_gm_same_value($current, $to)) { $count['already']++; continue; }
                        if (!binaryplane_gm_same_value($current, $from)) { $count['skipped']++; continue; }
                        if ($to === null) unset($item[$key]); else $item[$key] = $to;
                        $count['done']++;
                    }
                });
                continue;
            }

            $group = $entry['group'];
            if (($entry['op'] === 'added') === $redo) {
                if ($found) { $count['already']++; continue; }
                $list = array_values((array) ($settings[$group] ?? []));
                array_splice($list, min($entry['position'], count($list)), 0, [$entry['item']]);
                $settings[$group] = $list;
                $count['done']++;
            } else {
                if (!$found) { $count['already']++; continue; }
                $taken[$i] = ['item' => $found['item'], 'position' => $found['position']];
                $settings[$found['group']] = array_values(array_filter((array) $settings[$found['group']], function ($item) use ($entry) {
                    return !is_array($item) || (string) ($item['_id'] ?? '') !== $entry['id'];
                }));
                $count['done']++;
            }
        }

        if (!$count['done'] && !$count['already']) {
            return new WP_Error('changed', 'Nothing was put back, because these values were changed again or deleted since. Undo the newer change first.');
        }
        if ($removed === null) $removed = $taken; // the published kit comes first, then a draft
        return $count;
    });
    if (is_wp_error($result)) return $result;

    foreach ((array) $removed as $i => $taken) {
        $record['items'][$i] = array_merge($record['items'][$i], $taken);
    }
    $record['undone'] = $redo ? null : ['time' => time(), 'user' => wp_get_current_user()->display_name];
    update_option(BINARYPLANE_GM_HISTORY_PREFIX . $record['id'], $record, false);

    $message = $redo ? 'Done again.' : 'Undone.';
    if ($result['skipped']) {
        $message .= sprintf(
            ' %d value%s changed again since and stayed as %s.',
            $result['skipped'],
            $result['skipped'] === 1 ? ' was' : 's were',
            $result['skipped'] === 1 ? 'it is' : 'they are'
        );
    }
    return $message;
}

/* ──────────────────────────────────────────────────
   WHAT THE PANEL SHOWS
────────────────────────────────────────────────── */

/** "Size, tablet" for typography_font_size_tablet, or '' for keys the user never sees. */
function binaryplane_gm_history_label($key) {
    if ($key === 'title') return 'Name';
    if ($key === 'color') return 'Color';
    foreach (array_merge(binaryplane_gm_extra_fields('font'), binaryplane_gm_extra_fields('color')) as $extra) {
        if ($extra['key'] === $key) return $extra['label'];
    }

    $labels = [
        'size' => 'Size', 'weight' => 'Weight', 'line_height' => 'Line height', 'letter_spacing' => 'Letter spacing',
        'word_spacing' => 'Word spacing', 'family' => 'Family', 'style' => 'Style', 'transform' => 'Transform', 'decoration' => 'Decoration',
    ];
    foreach ($labels as $field => $label) {
        foreach (array_merge(['desktop', 'tablet', 'mobile'], BINARYPLANE_GM_EXTRA_BREAKPOINTS) as $bp) {
            if (binaryplane_gm_get_elementor_key($field, $bp) !== $key) continue;
            $responsive = binaryplane_gm_get_elementor_key($field, 'tablet') !== binaryplane_gm_get_elementor_key($field, 'desktop');
            return $label . ($responsive ? ', ' . str_replace('_extra', ' landscape', $bp) : '');
        }
    }
    return '';
}

/** "“Primary”", "3 fonts" or "2 fonts and 1 color" */
function binaryplane_gm_history_what(array $items) {
    if (count($items) === 1) {
        $name = $items[0]['name'] ?? ($items[0]['item']['title'] ?? '');
        return '“' . ($name !== '' ? $name : $items[0]['id']) . '”';
    }
    $parts = [];
    foreach (array_count_values(array_column($items, 'type')) as $type => $n) {
        $parts[] = $n . ' ' . $type . ($n !== 1 ? 's' : '');
    }
    return implode(' and ', $parts);
}

function binaryplane_gm_history_entry(array $record) {
    $items   = $record['items'];
    $verbs   = ['save' => 'Edited ', 'add' => 'Added ', 'duplicate' => 'Copied ', 'delete' => 'Deleted ', 'import' => 'Imported '];
    $details = [];
    $removes = [];

    foreach ($items as $item) {
        $name = binaryplane_gm_history_what([$item]);
        if ($item['op'] !== 'edited') {
            if (count($items) > 1) $details[] = ['label' => trim($name, '“”'), 'from' => '', 'to' => $item['op']];
            if (($item['op'] === 'deleted') === (bool) $record['undone']) $removes[] = trim($name, '“”');
            continue;
        }
        foreach ($item['changes'] as $key => $change) {
            $label = binaryplane_gm_history_label($key);
            if ($label === '') continue;
            $details[] = [
                'label' => (count($items) > 1 ? trim($name, '“”') . ': ' : '') . $label,
                'from'  => (string) binaryplane_gm_format_value($change[0]),
                'to'    => (string) binaryplane_gm_format_value($change[1]),
            ];
        }
    }

    return [
        'id'      => $record['id'],
        'source'  => 'globals',
        'tag'     => '',
        'time'    => $record['time'],
        'user'    => $record['user'],
        'title'   => ($verbs[$record['action']] ?? 'Changed ') . binaryplane_gm_history_what($items),
        'details' => $details,
        'can'     => $record['undone'] ? 'redo' : 'undo',
        'removes' => $removes,
        'undone'  => $record['undone'] ? binaryplane_gm_history_undone_text($record['undone']) : '',
    ];
}

function binaryplane_gm_history_undone_text(array $undone) {
    return sprintf('Undone %s, %s, by %s', binaryplane_gm_history_day($undone['time']), wp_date(get_option('time_format'), $undone['time']), $undone['user']);
}

function binaryplane_gm_history_day($time) {
    $day = wp_date('Y-m-d', $time);
    if ($day === wp_date('Y-m-d')) return 'today';
    if ($day === wp_date('Y-m-d', time() - DAY_IN_SECONDS)) return 'yesterday';
    return wp_date(get_option('date_format'), $time);
}

/** The newest changes from this plugin and its add-ons, as many as the panel asks for. */
function binaryplane_gm_history_list() {
    $shown   = min(2000, max(BINARYPLANE_GM_HISTORY_SHOWN, (int) binaryplane_gm_post_text('shown')));
    $entries = [];
    foreach (array_slice(binaryplane_gm_history_names(), 0, $shown + 1) as $name) {
        $record = binaryplane_gm_history_get(substr($name, strlen(BINARYPLANE_GM_HISTORY_PREFIX)));
        if ($record) $entries[] = binaryplane_gm_history_entry($record);
    }

    $entries = (array) apply_filters('binaryplane_gm_history_entries', $entries, $shown + 1);
    usort($entries, function ($a, $b) { return strcmp($b['id'], $a['id']); });

    $more    = count($entries) > $shown;
    $entries = array_slice($entries, 0, $shown);
    foreach ($entries as &$entry) {
        $entry['day']   = ucfirst(binaryplane_gm_history_day($entry['time']));
        $entry['clock'] = wp_date(get_option('time_format'), $entry['time']);
    }
    unset($entry);

    return ['entries' => $entries, 'more' => $more];
}

/* ──────────────────────────────────────────────────
   AJAX
────────────────────────────────────────────────── */

add_action('wp_ajax_binaryplane_gm_history', function () {
    binaryplane_gm_guard_ajax();
    wp_send_json_success(binaryplane_gm_history_list());
});

add_action('wp_ajax_binaryplane_gm_history_undo', function () {
    binaryplane_gm_guard_ajax();

    $source = binaryplane_gm_post_text('source');
    $id     = binaryplane_gm_post_text('id');
    $redo   = binaryplane_gm_post_text('redo') === '1';

    $result = $source === 'globals'
        ? binaryplane_gm_history_undo($id, $redo)
        : apply_filters('binaryplane_gm_history_undo', new WP_Error('gone', 'This change is no longer in the list.'), $source, $id, $redo);

    if (is_wp_error($result)) wp_send_json_error($result->get_error_message());
    wp_send_json_success(['message' => (string) $result] + binaryplane_gm_history_list());
});
