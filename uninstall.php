<?php
if (!defined('WP_UNINSTALL_PLUGIN')) exit;

/** Removes the history of changes (see includes/history.php). Your fonts and colors belong to Elementor and stay. */
function binaryplane_gm_delete_history() {
    global $wpdb;
    // phpcs:ignore WordPress.DB.DirectDatabaseQuery.DirectQuery, WordPress.DB.DirectDatabaseQuery.NoCaching -- WordPress has no function that lists options by prefix.
    $names = $wpdb->get_col($wpdb->prepare(
        "SELECT option_name FROM {$wpdb->options} WHERE option_name LIKE %s",
        $wpdb->esc_like('binaryplane_gm_history_') . '%'
    ));
    array_map('delete_option', $names);
}

if (is_multisite()) {
    foreach (get_sites(['fields' => 'ids', 'number' => 0]) as $binaryplane_gm_site_id) {
        switch_to_blog($binaryplane_gm_site_id);
        binaryplane_gm_delete_history();
        restore_current_blog();
    }
} else {
    binaryplane_gm_delete_history();
}
