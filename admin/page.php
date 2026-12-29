<?php
if (!defined('ABSPATH')) exit;

/** Shown instead of the tables when there is no kit to work on. */
function binaryplane_gm_render_unavailable() {
    $message = binaryplane_gm_elementor_ready()
        ? 'No active Elementor Kit found. Open any page in Elementor, go to Site Settings and save once, then come back here.'
        : 'Elementor is not active. Activate it on the Plugins screen to manage its global fonts and colors.';
    ?>
    <div class="wrap bnp-wrap bnp-ui">
        <header class="bnp-bar">
            <h1 class="bnp-brand"><span class="bnp-mark" aria-hidden="true">Aa</span> Elementor Globals</h1>
        </header>
        <div class="bnp-main">
            <hr class="wp-header-end">
            <div class="bnp-empty">
                <span class="dashicons dashicons-admin-plugins"></span>
                <p><strong>Nothing to show yet</strong></p>
                <p><?php echo esc_html($message); ?></p>
            </div>
        </div>
    </div>
    <?php
}

function binaryplane_gm_export_url($format, $scope, $active_tab, $base_url) {
    return wp_nonce_url(
        add_query_arg(['binaryplane_gm_export' => $format, 'export_scope' => $scope, 'tab' => $active_tab], $base_url),
        'binaryplane_gm_export'
    );
}

/** IDs of Elementor's built-in items, which can be edited but not deleted. */
function binaryplane_gm_builtin_ids($settings, $group) {
    return array_map('strval', array_column(binaryplane_gm_get_items($settings, [$group]), '_id'));
}

function binaryplane_gm_render_page() {
    if (!binaryplane_gm_get_kit_id()) {
        binaryplane_gm_render_unavailable();
        return;
    }

    $settings   = binaryplane_gm_get_kit_settings();
    $fonts      = binaryplane_gm_normalize_fonts(binaryplane_gm_get_fonts($settings));
    $colors     = binaryplane_gm_normalize_colors(binaryplane_gm_get_colors($settings));
    $active_tab = isset($_GET['tab']) ? sanitize_key(wp_unslash($_GET['tab'])) : 'fonts'; // phpcs:ignore WordPress.Security.NonceVerification.Recommended -- Only picks which tab to show.
    $base_url   = admin_url('admin.php?page=bnp-elementor-globals');
    ?>

    <div class="wrap bnp-wrap bnp-ui">

        <!-- Top bar -->
        <header class="bnp-bar">
            <h1 class="bnp-brand"><span class="bnp-mark" aria-hidden="true">Aa</span> Elementor Globals</h1>

            <nav class="bnp-tabs">
                <a href="<?php echo esc_url(add_query_arg('tab', 'fonts', $base_url)); ?>"
                   class="bnp-tab <?php echo $active_tab === 'fonts' ? 'is-active' : ''; ?>"<?php echo $active_tab === 'fonts' ? ' aria-current="page"' : ''; ?>>
                    Typography <span class="bnp-badge"><?php echo count($fonts); ?></span>
                </a>
                <a href="<?php echo esc_url(add_query_arg('tab', 'colors', $base_url)); ?>"
                   class="bnp-tab <?php echo $active_tab === 'colors' ? 'is-active' : ''; ?>"<?php echo $active_tab === 'colors' ? ' aria-current="page"' : ''; ?>>
                    Colors <span class="bnp-badge"><?php echo count($colors); ?></span>
                </a>
                <?php do_action('binaryplane_gm_tabs', $active_tab, $base_url); ?>
            </nav>

            <div class="bnp-actions">

                <button class="bnp-btn bnp-btn--secondary" id="bnp-history-btn" type="button" aria-haspopup="dialog">
                    <span class="dashicons dashicons-backup"></span> History
                </button>

                <!-- Tab-scoped export -->
                <?php if (in_array($active_tab, ['fonts', 'colors'], true)): ?>
                <a href="<?php echo esc_url(binaryplane_gm_export_url('json', $active_tab, $active_tab, $base_url)); ?>"
                   class="bnp-btn bnp-btn--secondary" title="Export current tab only">
                    <span class="dashicons dashicons-download"></span>
                    Export <?php echo $active_tab === 'fonts' ? 'Fonts' : 'Colors'; ?> JSON
                </a>
                <a href="<?php echo esc_url(binaryplane_gm_export_url('csv', $active_tab, $active_tab, $base_url)); ?>"
                   class="bnp-btn bnp-btn--secondary" title="Export current tab only">
                    <span class="dashicons dashicons-media-spreadsheet"></span> CSV
                </a>
                <?php endif; ?>

                <!-- Export all -->
                <div class="bnp-dropdown-wrap">
                    <button class="bnp-btn bnp-btn--secondary bnp-dropdown-trigger" type="button">
                        <span class="dashicons dashicons-database-export"></span> Export all
                        <span class="bnp-chevron"></span>
                    </button>
                    <div class="bnp-dropdown-menu">
                        <a href="<?php echo esc_url(binaryplane_gm_export_url('json', 'all', $active_tab, $base_url)); ?>" class="bnp-dropdown-item">
                            <span class="dashicons dashicons-media-code"></span> All as JSON
                        </a>
                        <a href="<?php echo esc_url(binaryplane_gm_export_url('csv', 'all', $active_tab, $base_url)); ?>" class="bnp-dropdown-item">
                            <span class="dashicons dashicons-media-spreadsheet"></span> All as CSV
                        </a>
                    </div>
                </div>

                <!-- Import -->
                <button class="bnp-btn bnp-btn--secondary" id="bnp-import-btn" type="button">
                    <span class="dashicons dashicons-upload"></span> Import
                </button>
                <input type="file" id="bnp-import-file" accept=".json,.csv" style="display:none;">

            </div>
        </header>

        <div class="bnp-main">
        <hr class="wp-header-end"><!-- WordPress moves its notices here -->

        <!-- Import -->
        <div id="bnp-import-bar" style="display:none;" class="bnp-ui-panel bnp-import-bar">
            <div class="bnp-import-text">
                <span id="bnp-import-filename"></span>
                <span id="bnp-import-info"></span>
                <p class="bnp-hint">Values in the file replace the current ones, and blank cells clear them.</p>
            </div>
            <div class="bnp-import-actions">
                <span id="bnp-import-status" role="status"></span>
                <button id="bnp-import-cancel" class="bnp-btn bnp-btn--secondary" type="button">Cancel</button>
                <button id="bnp-import-confirm" class="bnp-btn bnp-btn--primary" type="button" style="display:none;">Import file</button>
            </div>
        </div>

        <!-- ── TYPOGRAPHY ── -->
        <?php if ($active_tab === 'fonts'): ?>
            <?php if (empty($fonts)): ?>
                <div class="bnp-empty">
                    <span class="dashicons dashicons-editor-textcolor"></span>
                    <p><strong>No typography styles found.</strong></p>
                    <p>Add global fonts in Elementor &rarr; Site Settings &rarr; Typography.</p>
                </div>
            <?php else: ?>
                <section class="bnp-ui-panel bnp-list">
                <div class="bnp-list-top">
                    <div>
                        <div>
                            <h2 class="bnp-list-title">Global fonts</h2>
                            <p class="bnp-hint">Click a value to edit it, or Aa to see it large. Right-click a row for more.</p>
                        </div>
                        <div class="bnp-columns" role="group" aria-label="Columns to show">
                            <span class="bnp-columns-label">Show</span>
                            <label class="bnp-so-check"><input type="checkbox" id="bnp-so-desk" checked> Desktop</label>
                            <label class="bnp-so-check"><input type="checkbox" id="bnp-so-tab" checked> Tablet</label>
                            <label class="bnp-so-check"><input type="checkbox" id="bnp-so-mob" checked> Mobile</label>
                        </div>
                    </div>
                    <!-- Lies over the heading while rows are ticked -->
                    <div class="bnp-bulk-bar" id="bnp-bulk-bar">
                        <span id="bnp-bulk-count" role="status">0 selected</span>
                        <div class="bnp-bulk-actions">
                            <button class="bnp-btn bnp-btn--secondary" id="bnp-bulk-cancel" type="button">Cancel</button>
                            <button class="bnp-btn bnp-btn--danger" id="bnp-bulk-delete" type="button">Delete selected</button>
                        </div>
                    </div>
                </div>
                <div class="bnp-table-wrap">
                    <table class="bnp-table bnp-globals bnp-globals--fonts">
                        <thead>
                            <tr>
                                <th rowspan="2" class="col-check">
                                    <input type="checkbox" id="bnp-check-all" title="Select all">
                                </th>
                                <th rowspan="2" class="col-preview"><span class="bnp-sr">Preview</span></th>
                                <th rowspan="2" class="col-name">Name</th>
                                <th rowspan="2" class="col-id">ID</th>
                                <th rowspan="2">Family</th>
                                <th rowspan="2">Style</th>
                                <th rowspan="2">Transform</th>
                                <th rowspan="2">Decoration</th>
                                <th rowspan="2">Weight</th>
                                <th colspan="4" scope="colgroup" class="bnp-th-desk"><span class="dashicons dashicons-desktop"></span>Desktop</th>
                                <th colspan="4" scope="colgroup" class="bnp-th-tab"><span class="dashicons dashicons-tablet"></span>Tablet</th>
                                <th colspan="4" scope="colgroup" class="bnp-th-mob"><span class="dashicons dashicons-smartphone"></span>Mobile</th>
                            </tr>
                            <tr>
                                <?php foreach (['desk', 'tab', 'mob'] as $cls_suffix): ?>
                                <?php foreach (['Size' => 'Size', 'Line' => 'Line height', 'Letter' => 'Letter spacing', 'Word' => 'Word spacing'] as $short => $full): ?>
                                <th class="bnp-th bnp-th-<?php echo esc_attr($cls_suffix); ?>" title="<?php echo esc_attr($full); ?>"><?php echo esc_html($short); ?></th>
                                <?php endforeach; ?>
                                <?php endforeach; ?>
                            </tr>
                        </thead>
                        <tbody>
                        <?php
                        $builtin = binaryplane_gm_builtin_ids($settings, 'system_typography');
                        foreach ($fonts as $font):
                            $fid          = $font['id'];
                            $fam          = $font['family'];
                            $f_style      = $font['style'];
                            $f_weight     = $font['desktop']['weight'];
                            $f_transform  = $font['transform'];
                            $f_decoration = $font['decoration'];

                            // Build inline style for the table-cell preview chip
                            $preview_style = 'font-family:' . ($fam ? "'" . str_replace("'", "\\'", $fam) . "'" : 'inherit') . ';';
                            if ($f_style)                               $preview_style .= 'font-style:'      . $f_style      . ';';
                            if ($f_weight && $f_weight !== '—')         $preview_style .= 'font-weight:'     . $f_weight     . ';';
                            if ($f_transform)                           $preview_style .= 'text-transform:'  . $f_transform  . ';';
                            if ($f_decoration)                          $preview_style .= 'text-decoration:' . $f_decoration . ';';
                        ?>
                            <tr class="bnp-font-row">
                                <!-- Checkbox -->
                                <td class="col-check">
                                    <input type="checkbox" class="bnp-row-check" data-type="font" data-id="<?php echo esc_attr($fid); ?>"
                                           <?php if (in_array($fid, $builtin, true)): ?>disabled title="Built into Elementor: can be edited, not deleted"<?php endif; ?>>
                                </td>
                                <!-- Preview -->
                                <td class="col-preview">
                                    <button class="bnp-preview"
                                          type="button"
                                          title="Open this font"
                                          style="<?php echo esc_attr($preview_style); ?>"
                                          data-font-family="<?php echo esc_attr(($fam && $fam !== '—') ? $fam : ''); ?>"
                                          data-font-label="<?php echo esc_attr($font['label'] ?: ''); ?>"
                                          data-font-style="<?php echo esc_attr($f_style); ?>"
                                          data-font-transform="<?php echo esc_attr($f_transform); ?>"
                                          data-font-decoration="<?php echo esc_attr($f_decoration); ?>"
                                          data-font-weight="<?php echo esc_attr($f_weight); ?>"
                                          data-font-size="<?php echo esc_attr($font['desktop']['size'] ?? ''); ?>"
                                    >Aa</button>
                                </td>
                                <!-- Name -->
                                <td class="col-name"><span contenteditable="true" spellcheck="false"
                                          data-type="font" data-id="<?php echo esc_attr($fid); ?>" data-field="name" data-bp=""
                                          <?php echo $font['label'] ? '' : 'class="bnp-val-empty"'; ?>
                                    ><?php echo esc_html($font['label'] ?: '—'); ?></span></td>
                                <!-- ID (read-only) -->
                                <td class="col-id"><span class="bnp-id"><?php echo esc_html($font['id']); ?></span></td>
                                <!-- Family -->
                                <td><span contenteditable="true" spellcheck="false"
                                          data-type="font" data-id="<?php echo esc_attr($fid); ?>" data-field="family" data-bp=""
                                    ><?php echo esc_html(($fam && $fam !== '—') ? $fam : '—'); ?></span></td>
                                <!-- Style / Transform / Decoration -->
                                <?php
                                $flat_options = [
                                    'style'      => [''  => '—', 'normal' => 'Normal', 'italic' => 'Italic', 'oblique' => 'Oblique'],
                                    'transform'  => [''  => '—', 'none' => 'None', 'capitalize' => 'Capitalize', 'uppercase' => 'Uppercase', 'lowercase' => 'Lowercase'],
                                    'decoration' => [''  => '—', 'none' => 'None', 'underline' => 'Underline', 'overline' => 'Overline', 'line-through' => 'Line-through'],
                                ];
                                foreach (['style', 'transform', 'decoration'] as $flat):
                                    $v = $font[$flat] ?? '';
                                    $v = ($v === '—') ? '' : $v;
                                ?>
                                <td>
                                    <?php $label = $flat_options[$flat][$v] ?? '—'; ?>
                                    <span class="bnp-select-trigger"
                                          data-type="font" data-id="<?php echo esc_attr($fid); ?>" data-field="<?php echo esc_attr($flat); ?>" data-bp=""
                                          data-value="<?php echo esc_attr($v); ?>"><?php echo esc_html($label); ?></span>
                                </td>
                                <?php endforeach; ?>

                                <!-- Weight (flat — same value across all breakpoints) -->
                                <?php $fw = $font['desktop']['weight'] ?? ''; $fw_empty = (!$fw || $fw === '—'); ?>
                                <td><span contenteditable="true" spellcheck="false"
                                          data-type="font" data-id="<?php echo esc_attr($fid); ?>" data-field="weight" data-bp=""
                                          <?php echo $fw_empty ? 'class="bnp-val-empty"' : ''; ?>
                                    ><?php echo esc_html($fw_empty ? '—' : $fw); ?></span></td>

                                <!-- Responsive columns (size, line-height, letter-spacing, word-spacing) -->
                                <?php
                                $bp_map = ['desktop' => 'desk', 'tablet' => 'tab', 'mobile' => 'mob'];
                                foreach ($bp_map as $bp => $cls_suffix):
                                    foreach (['size', 'line_height', 'letter_spacing', 'word_spacing'] as $key):
                                        $v     = $font[$bp][$key] ?? '—';
                                        $empty = ($v === '—' || $v === '');
                                ?>
                                    <td class="bnp-td-<?php echo esc_attr($cls_suffix); ?>">
                                        <span contenteditable="true" spellcheck="false"
                                              data-type="font" data-id="<?php echo esc_attr($fid); ?>"
                                              data-field="<?php echo esc_attr($key); ?>"
                                              data-bp="<?php echo esc_attr($bp); ?>"
                                              <?php echo $empty ? 'class="bnp-val-empty"' : ''; ?>
                                        ><?php echo esc_html($empty ? '—' : $v); ?></span>
                                    </td>
                                <?php   endforeach;
                                endforeach; ?>
                            </tr>
                        <?php endforeach; ?>
                        </tbody>
                    </table>
                </div>
                <div class="bnp-table-footer">
                    <button class="bnp-btn bnp-btn--secondary bnp-add-row" type="button" data-type="font">
                        <span class="dashicons dashicons-plus-alt2"></span> Add font
                    </button>
                </div>
                </section>
            <?php endif; ?>
        <?php endif; ?>

        <!-- ── COLORS ── -->
        <?php if ($active_tab === 'colors'): ?>
            <?php if (empty($colors)): ?>
                <div class="bnp-empty">
                    <span class="dashicons dashicons-admin-appearance"></span>
                    <p><strong>No colors found.</strong></p>
                    <p>Add global colors in Elementor &rarr; Site Settings &rarr; Global Colors.</p>
                </div>
            <?php else: ?>
                <section class="bnp-ui-panel bnp-list">
                <div class="bnp-list-top">
                    <div>
                        <div>
                            <h2 class="bnp-list-title">Global colors</h2>
                            <p class="bnp-hint">Click a swatch to pick a color, or type a value. Right-click a row for more.</p>
                        </div>
                    </div>
                    <!-- Lies over the heading while rows are ticked -->
                    <div class="bnp-bulk-bar" id="bnp-bulk-bar">
                        <span id="bnp-bulk-count" role="status">0 selected</span>
                        <div class="bnp-bulk-actions">
                            <button class="bnp-btn bnp-btn--secondary" id="bnp-bulk-cancel" type="button">Cancel</button>
                            <button class="bnp-btn bnp-btn--danger" id="bnp-bulk-delete" type="button">Delete selected</button>
                        </div>
                    </div>
                </div>
                <div class="bnp-table-wrap">
                    <table class="bnp-table bnp-globals bnp-globals--colors">
                        <thead>
                            <tr>
                                <th class="col-check">
                                    <input type="checkbox" id="bnp-check-all" title="Select all">
                                </th>
                                <th class="col-name">Name</th>
                                <th class="col-id">ID</th>
                                <th>Hex / RGBA</th>
                            </tr>
                        </thead>
                        <tbody>
                        <?php
                        $builtin = binaryplane_gm_builtin_ids($settings, 'system_colors');
                        foreach ($colors as $color):
                            $cid = $color['id'];
                            $hex = $color['value'] ?: '';
                        ?>
                            <tr>
                                <!-- Checkbox -->
                                <td class="col-check">
                                    <input type="checkbox" class="bnp-row-check" data-type="color" data-id="<?php echo esc_attr($cid); ?>"
                                           <?php if (in_array($cid, $builtin, true)): ?>disabled title="Built into Elementor: can be edited, not deleted"<?php endif; ?>>
                                </td>
                                <!-- Name (editable) -->
                                <td class="col-name"><span contenteditable="true" spellcheck="false"
                                          data-type="color" data-id="<?php echo esc_attr($cid); ?>" data-field="name" data-bp=""
                                          <?php echo $color['label'] ? '' : 'class="bnp-val-empty"'; ?>
                                    ><?php echo esc_html($color['label'] ?: '—'); ?></span></td>
                                <!-- ID (read-only) -->
                                <td class="col-id"><span class="bnp-id"><?php echo esc_html($color['id']); ?></span></td>
                                <!-- Swatch + Hex inline -->
                                <td>
                                    <div class="bnp-color-cell">
                                        <button class="bnp-swatch-wrap" title="Pick color" type="button">
                                            <span class="bnp-swatch-color" style="background:<?php echo esc_attr($hex); ?>;"></span>
                                        </button>
                                        <span contenteditable="true" spellcheck="false"
                                              class="bnp-hex<?php echo $hex ? '' : ' bnp-val-empty'; ?>"
                                              data-type="color" data-id="<?php echo esc_attr($cid); ?>" data-field="value" data-bp=""
                                        ><?php echo esc_html($hex ?: '—'); ?></span>
                                    </div>
                                </td>
                            </tr>
                        <?php endforeach; ?>
                        </tbody>
                    </table>
                </div>
                <div class="bnp-table-footer">
                    <button class="bnp-btn bnp-btn--secondary bnp-add-row" type="button" data-type="color">
                        <span class="dashicons dashicons-plus-alt2"></span> Add color
                    </button>
                </div>
                </section>
            <?php endif; ?>
        <?php endif; ?>

        <?php do_action('binaryplane_gm_panels', $active_tab); ?>

        </div><!-- /.bnp-main -->
    </div>

    <!-- Font Preview Modal -->
    <div id="bnp-font-modal" class="bnp-ui bnp-font-modal" role="dialog" aria-modal="true" aria-label="Font Preview" style="display:none;">
        <div class="bnp-font-modal-backdrop"></div>
        <div class="bnp-font-modal-box">

            <!-- Header -->
            <div class="bnp-font-modal-header">
                <div class="bnp-font-modal-title" id="bnp-font-modal-title">Font Preview</div>
                <button class="bnp-btn bnp-btn--icon" id="bnp-font-modal-close" type="button" aria-label="Close">
                    <span class="dashicons dashicons-no-alt"></span>
                </button>
            </div>

            <!-- Body: two panels -->
            <div class="bnp-font-modal-body">

                <!-- LEFT: editable preview -->
                <div class="bnp-fmp-left">
                    <div id="bnp-fmp-preview" class="bnp-fmp-preview" contenteditable="true" spellcheck="false">The quick brown fox jumps over the lazy dog</div>
                </div>

                <!-- RIGHT: controls -->
                <div class="bnp-fmp-right">

                    <!-- Family -->
                    <div class="bnp-fmp-group">
                        <label class="bnp-fmp-label" for="bnp-fmp-family">Family</label>
                        <div class="bnp-fmp-family-wrap">
                            <input type="text" id="bnp-fmp-family" class="bnp-fmp-input" placeholder="Search fonts…" autocomplete="off" spellcheck="false">
                            <div id="bnp-fmp-family-list" class="bnp-fmp-family-list" style="display:none;"></div>
                        </div>
                    </div>

                    <!-- Style -->
                    <div class="bnp-fmp-group">
                        <span class="bnp-fmp-label">Style</span>
                        <div class="bnp-fmp-pills" data-fmp-field="style">
                            <button class="bnp-fmp-pill" data-value="" type="button">—</button>
                            <button class="bnp-fmp-pill" data-value="normal" type="button">Normal</button>
                            <button class="bnp-fmp-pill" data-value="italic" type="button"><em>Italic</em></button>
                            <button class="bnp-fmp-pill" data-value="oblique" type="button">Oblique</button>
                        </div>
                    </div>

                    <!-- Transform -->
                    <div class="bnp-fmp-group">
                        <span class="bnp-fmp-label">Transform</span>
                        <div class="bnp-fmp-pills" data-fmp-field="transform">
                            <button class="bnp-fmp-pill" data-value="" type="button">—</button>
                            <button class="bnp-fmp-pill" data-value="none" type="button">None</button>
                            <button class="bnp-fmp-pill" data-value="capitalize" type="button">Capitalize</button>
                            <button class="bnp-fmp-pill" data-value="uppercase" type="button">UPPER</button>
                            <button class="bnp-fmp-pill" data-value="lowercase" type="button">lower</button>
                        </div>
                    </div>

                    <!-- Decoration -->
                    <div class="bnp-fmp-group">
                        <span class="bnp-fmp-label">Decoration</span>
                        <div class="bnp-fmp-pills" data-fmp-field="decoration">
                            <button class="bnp-fmp-pill" data-value="" type="button">—</button>
                            <button class="bnp-fmp-pill" data-value="none" type="button">None</button>
                            <button class="bnp-fmp-pill" data-value="underline" type="button" style="text-decoration:underline;">Underline</button>
                            <button class="bnp-fmp-pill" data-value="overline" type="button" style="text-decoration:overline;">Overline</button>
                            <button class="bnp-fmp-pill" data-value="line-through" type="button" style="text-decoration:line-through;">Strike</button>
                        </div>
                    </div>

                    <!-- Weight (flat — applies to all breakpoints) -->
                    <div class="bnp-fmp-group">
                        <label class="bnp-fmp-label" for="bnp-fmp-weight">Weight</label>
                        <div class="bnp-fmp-row bnp-fmp-row--weight">
                            <input type="text" id="bnp-fmp-weight" class="bnp-fmp-input" placeholder="400" spellcheck="false">
                            <input type="range" id="bnp-fmp-weight-slider" class="bnp-fmp-slider" min="100" max="900" step="100" value="400">
                        </div>
                    </div>

                    <!-- Breakpoint tabs + fields -->
                    <div class="bnp-fmp-group bnp-fmp-group--bp">
                        <div class="bnp-fmp-bp-tabs">
                            <button class="bnp-fmp-bp-tab is-active" data-bp="desktop" type="button">
                                <span class="dashicons dashicons-desktop"></span> Desktop
                            </button>
                            <button class="bnp-fmp-bp-tab" data-bp="tablet" type="button">
                                <span class="dashicons dashicons-tablet"></span> Tablet
                            </button>
                            <button class="bnp-fmp-bp-tab" data-bp="mobile" type="button">
                                <span class="dashicons dashicons-smartphone"></span> Mobile
                            </button>
                        </div>
                        <?php
                        // units: first entry is the default unit; '' = unitless (for line-height)
                        $bp_field_cfg = [
                            'size'           => ['label' => 'Size',           'min' => 8,   'max' => 120, 'step' => 1,    'units' => ['px','em','rem','vw','custom']],
                            'line_height'    => ['label' => 'Line height',    'min' => 0.5, 'max' => 4,   'step' => 0.05, 'units' => ['','px','em','rem','custom']],
                            'letter_spacing' => ['label' => 'Letter spacing', 'min' => -5,  'max' => 20,  'step' => 0.1,  'units' => ['px','em','rem','custom']],
                            'word_spacing'   => ['label' => 'Word spacing',   'min' => -10, 'max' => 50,  'step' => 0.5,  'units' => ['px','em','rem','custom']],
                        ];
                        $unit_labels = ['' => 'unitless', 'px' => 'px', 'em' => 'em', 'rem' => 'rem', 'vw' => 'vw', 'custom' => 'custom'];
                        ?>
                        <?php foreach (['desktop' => 'desk', 'tablet' => 'tab', 'mobile' => 'mob'] as $bp => $bpcls): ?>
                        <div class="bnp-fmp-bp-panel bnp-fmp-bp-panel--<?php echo esc_attr($bpcls); ?>" data-bp="<?php echo esc_attr($bp); ?>" <?php echo $bp !== 'desktop' ? 'style="display:none;"' : ''; ?>>
                            <?php foreach ($bp_field_cfg as $field => $cfg): ?>
                            <div class="bnp-fmp-row">
                                <label class="bnp-fmp-row-label"><?php echo esc_html($cfg['label']); ?></label>
                                <input type="text" class="bnp-fmp-input bnp-fmp-bp-input"
                                       data-bp="<?php echo esc_attr($bp); ?>"
                                       data-field="<?php echo esc_attr($field); ?>"
                                       placeholder="—" spellcheck="false">
                                <select class="bnp-fmp-unit"
                                        data-bp="<?php echo esc_attr($bp); ?>"
                                        data-field="<?php echo esc_attr($field); ?>"
                                        data-default-unit="<?php echo esc_attr($cfg['units'][0]); ?>">
                                    <?php foreach ($cfg['units'] as $u): ?>
                                    <option value="<?php echo esc_attr($u); ?>"><?php echo esc_html($unit_labels[$u] ?? $u); ?></option>
                                    <?php endforeach; ?>
                                </select>
                                <input type="range" class="bnp-fmp-slider"
                                       data-bp="<?php echo esc_attr($bp); ?>"
                                       data-field="<?php echo esc_attr($field); ?>"
                                       min="<?php echo esc_attr($cfg['min']); ?>"
                                       max="<?php echo esc_attr($cfg['max']); ?>"
                                       step="<?php echo esc_attr($cfg['step']); ?>"
                                       value="<?php echo esc_attr($cfg['min']); ?>">
                            </div>
                            <?php endforeach; ?>
                        </div>
                        <?php endforeach; ?>
                    </div>

                </div><!-- /.bnp-fmp-right -->
            </div><!-- /.bnp-font-modal-body -->

            <!-- Saved settings panel -->
            <div class="bnp-fmp-saved-wrap">
                <button class="bnp-fmp-saved-toggle" type="button" id="bnp-fmp-saved-toggle">
                    Values before this change
                    <span class="bnp-chevron"></span>
                </button>
                <div class="bnp-fmp-saved-panel" id="bnp-fmp-saved-panel">
                    <div class="bnp-fmp-saved-inner">
                        <div id="bnp-fmp-saved-content" class="bnp-fmp-saved-content"></div>
                    </div>
                </div>
            </div>

            <!-- Footer -->
            <div class="bnp-font-modal-footer">
                <span class="bnp-fmp-footer-hint">Changes go into the table first. Nothing on your site changes until you save there.</span>
                <div class="bnp-fmp-footer-actions">
                    <button class="bnp-btn bnp-btn--secondary" id="bnp-font-modal-cancel" type="button">Cancel</button>
                    <button class="bnp-btn bnp-btn--primary" id="bnp-font-modal-apply" type="button">Apply to table</button>
                </div>
            </div>

        </div><!-- /.bnp-font-modal-box -->
    </div>

    <!-- Save bar, shown once something changed -->
    <div id="bnp-save-bar" class="bnp-ui">
        <span id="bnp-save-bar-msg">You have unsaved changes</span>
        <span class="bnp-dots" aria-hidden="true"><i></i><i></i><i></i></span>
        <span id="bnp-save-status" role="status"></span>
        <button id="bnp-discard-btn" class="bnp-btn bnp-btn--ghost" type="button">Discard</button>
        <button id="bnp-save-btn" class="bnp-btn bnp-btn--primary" type="button">Save changes</button>
    </div>

    <?php
}
