/* BNP Elementor Globals – Admin Script */
(function () {
    'use strict';

    // bnpData is the name addons know this object by
    var bnpData = window.bnpData = window.binaryplaneGlobals;
    var ajaxUrl = bnpData.ajaxUrl;
    var nonce   = bnpData.nonce;
    var screens = bnpData.screens; // biggest first: { bp, cls, label, icon, size, extra }
    var extras  = bnpData.extras;  // values of add-ons, see binaryplane_gm_extra_fields(): type => field => { key, label, for, bp }

    // The add-on's field that stands in for a normal one on a screen, e.g. style_tablet, or undefined
    function extraOn(type, field, bp) {
        return Object.keys(extras[type]).filter(function (f) { return extras[type][f].for === field && extras[type][f].bp === bp; })[0];
    }
    // The add-on's fields with a column of their own
    var extraColumns = Object.keys(extras.color).filter(function (f) { return !extras.color[f].for; });

    var dirty      = {};
    var saveBar    = document.getElementById('bnp-save-bar');

    // Context menu extension registry — addons push { types, icon, label, action(row,type,id,name) } here
    window.bnpCtxExtensions = window.bnpCtxExtensions || [];
    var saveBtn    = document.getElementById('bnp-save-btn');
    var discardBtn = document.getElementById('bnp-discard-btn');
    var saveStatus = document.getElementById('bnp-save-status');

    // Build Google font lookup at the top so loadGoogleFont can reference it
    // regardless of where it appears in the file.
    var googleFontSet = {};
    ((bnpData.fonts || {}).google || []).forEach(function (f) { googleFontSet[f] = true; });

    /* ──────────────────────────────────────────────────
       COLOR UTILITIES
    ────────────────────────────────────────────────── */

    function hexToRgba(hex) {
        hex = hex.replace(/^#/, '');
        if (!/^[0-9a-f]+$/i.test(hex)) return null;
        if (hex.length === 3 || hex.length === 4) hex = hex.split('').map(function(c){ return c+c; }).join('');
        if (hex.length === 6)  hex += 'ff';
        if (hex.length !== 8)  return null;
        return {
            r: parseInt(hex.slice(0, 2), 16),
            g: parseInt(hex.slice(2, 4), 16),
            b: parseInt(hex.slice(4, 6), 16),
            a: +(parseInt(hex.slice(6, 8), 16) / 255).toFixed(2)
        };
    }

    function rgbaToHex(r, g, b, a) {
        var alpha = Math.round((a === undefined ? 1 : a) * 255);
        return '#' + [r, g, b, alpha].map(function(v) {
            return ('0' + Math.max(0, Math.min(255, v)).toString(16)).slice(-2);
        }).join('');
    }

    function rgbaToHex6(r, g, b) {
        return '#' + [r, g, b].map(function(v) {
            return ('0' + Math.max(0, Math.min(255, v)).toString(16)).slice(-2);
        }).join('');
    }

    function rgbaStringToComponents(str) {
        var m = str.match(/rgba?\s*\(\s*([\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)(?:\s*,\s*([\d.]+))?\s*\)/i);
        if (!m) return null;
        return { r: +m[1], g: +m[2], b: +m[3], a: m[4] !== undefined ? +m[4] : 1 };
    }

    function toRgbaString(r, g, b, a) {
        return 'rgba(' + r + ', ' + g + ', ' + b + ', ' + (a !== undefined ? a : 1) + ')';
    }

    // Any color the picker can show: hex or rgb()/rgba(). Null for the rest, e.g. var(--x).
    function parseColor(str) {
        return hexToRgba(str) || rgbaStringToComponents(str);
    }

    /* ──────────────────────────────────────────────────
       COLOR PICKER POPOVER
    ────────────────────────────────────────────────── */

    var activePopover = null;

    function closeActivePopover() {
        if (activePopover) {
            activePopover.remove();
            activePopover = null;
        }
    }

    document.addEventListener('click', function (e) {
        if (activePopover && !activePopover.contains(e.target) && !e.target.closest('.bnp-swatch-wrap')) {
            closeActivePopover();
        }
    });

    function openColorPicker(swatchWrap, hexSpan, colorId) {
        closeActivePopover();
        var extra = extras.color[hexSpan.dataset.field];

        var currentHex = hexSpan.textContent.trim();
        if (currentHex === '—') currentHex = hexSpan.dataset.from || '';

        // Ensure 6-digit hex for native input
        var parsed = parseColor(currentHex);
        var rgba   = parsed || { r: 0, g: 0, b: 0, a: 1 };
        // The hex field cannot hold rgba(); show the same color as hex
        if (parsed && currentHex.charAt(0) !== '#') currentHex = rgbaToHex(rgba.r, rgba.g, rgba.b, rgba.a);
        var hex6 = rgbaToHex6(rgba.r, rgba.g, rgba.b);

        var pop = document.createElement('div');
        pop.className = 'bnp-ui bnp-color-popover';
        pop.innerHTML =
            '<div class="bnp-cp-header"></div>' +
            '<div class="bnp-cp-preview"><div class="bnp-cp-preview-bar"></div></div>' +
            '<div class="bnp-cp-body">' +
                '<div class="bnp-cp-row">' +
                    '<label class="bnp-cp-label">Pick</label>' +
                    '<input class="bnp-cp-native" type="color" >' +
                '</div>' +
                '<div class="bnp-cp-row">' +
                    '<label class="bnp-cp-label">Hex</label>' +
                    '<input class="bnp-cp-hex" type="text" maxlength="9" spellcheck="false" placeholder="#rrggbb or #rrggbbaa">' +
                '</div>' +
                '<div class="bnp-cp-row">' +
                    '<label class="bnp-cp-label">RGBA</label>' +
                    '<input class="bnp-cp-rgba" type="text" spellcheck="false" placeholder="rgba(255, 255, 255, 1)">' +
                '</div>' +
                '<div class="bnp-cp-row">' +
                    '<label class="bnp-cp-label">Opacity</label>' +
                    '<div class="bnp-cp-alpha-wrap">' +
                        '<input class="bnp-cp-alpha" type="range" min="0" max="1" step="0.01">' +
                        '<span class="bnp-cp-alpha-val"></span>' +
                    '</div>' +
                '</div>' +
                '<button class="bnp-cp-apply bnp-btn bnp-btn--primary" type="button">Apply to table</button>' +
            '</div>';

        var nativeInput = pop.querySelector('.bnp-cp-native');
        var hexInput    = pop.querySelector('.bnp-cp-hex');
        var rgbaInput   = pop.querySelector('.bnp-cp-rgba');
        var alphaInput  = pop.querySelector('.bnp-cp-alpha');
        var alphaVal    = pop.querySelector('.bnp-cp-alpha-val');
        var previewBar  = pop.querySelector('.bnp-cp-preview-bar');

        // Set as properties, never as HTML: the stored value may come from an imported file
        var nameEl = swatchWrap.closest('tr').querySelector('[data-field="name"]');
        pop.querySelector('.bnp-cp-header').textContent = ((nameEl && nameEl.textContent.trim()) || 'Color')
            + (extra ? ', ' + (extra.for ? screens.filter(function (s) { return s.bp === extra.bp; })[0].label : extra.label).toLowerCase() : '');
        nativeInput.value    = hex6;
        hexInput.value       = parsed ? currentHex : '';
        rgbaInput.value      = parsed ? toRgbaString(rgba.r, rgba.g, rgba.b, rgba.a) : '';
        alphaInput.value     = rgba.a;
        alphaVal.textContent = rgba.a;

        function updatePreview(hex) {
            previewBar.style.backgroundColor = hex;
            alphaInput.style.setProperty('--fmp-pct', (alphaInput.value * 100) + '%');
        }
        updatePreview(currentHex);

        // Native picker → update hex + rgba + alpha
        nativeInput.addEventListener('input', function () {
            var h = nativeInput.value;
            var r2 = hexToRgba(h + 'ff');
            var alpha = parseFloat(alphaInput.value);
            if (!r2) return;
            var fullHex = rgbaToHex(r2.r, r2.g, r2.b, alpha);
            hexInput.value  = fullHex;
            rgbaInput.value = toRgbaString(r2.r, r2.g, r2.b, alpha);
            updatePreview(fullHex);
        });

        // Hex input → update native + rgba + alpha
        hexInput.addEventListener('input', function () {
            var h = hexInput.value.trim();
            if (!h.startsWith('#')) h = '#' + h;
            var r2 = hexToRgba(h);
            if (!r2) return;
            nativeInput.value = rgbaToHex6(r2.r, r2.g, r2.b);
            alphaInput.value  = r2.a;
            alphaVal.textContent = r2.a;
            rgbaInput.value   = toRgbaString(r2.r, r2.g, r2.b, r2.a);
            updatePreview(h);
        });

        // RGBA input → update native + hex + alpha
        rgbaInput.addEventListener('input', function () {
            var c = rgbaStringToComponents(rgbaInput.value.trim());
            if (!c) return;
            var fullHex = rgbaToHex(c.r, c.g, c.b, c.a);
            nativeInput.value = rgbaToHex6(c.r, c.g, c.b);
            hexInput.value    = fullHex;
            alphaInput.value  = c.a;
            alphaVal.textContent = c.a;
            updatePreview(fullHex);
        });

        // Alpha slider → update hex + rgba
        alphaInput.addEventListener('input', function () {
            var alpha = parseFloat(alphaInput.value);
            alphaVal.textContent = alpha;
            var c = rgbaStringToComponents(rgbaInput.value) || hexToRgba(hexInput.value);
            if (!c) return;
            var fullHex = rgbaToHex(c.r, c.g, c.b, alpha);
            hexInput.value  = fullHex;
            rgbaInput.value = toRgbaString(c.r, c.g, c.b, alpha);
            updatePreview(fullHex);
        });

        // Into the table. False when it is not a complete color yet
        function commit() {
            var finalHex = hexInput.value.trim();
            if (finalHex && finalHex.charAt(0) !== '#') finalHex = '#' + finalHex;

            // Nothing picked, or not a complete color yet
            if (!finalHex) return true;
            if (!hexToRgba(finalHex)) { hexInput.focus(); hexInput.select(); return false; }

            // Update the hex span text + mark dirty
            hexSpan.textContent = finalHex;
            hexSpan.classList.remove('bnp-val-empty');
            markDirty(hexSpan);

            syncLooks(hexSpan);
            return true;
        }
        pop.querySelector('.bnp-cp-apply').addEventListener('click', function () { if (commit()) closeActivePopover(); });

        document.body.appendChild(pop);
        var startHex = hexInput.value;
        document.dispatchEvent(new CustomEvent('binaryplane-gm:color-window', { detail: {
            box: pop, field: hexSpan.dataset.field, screens: screens, placeThumb: placeThumb,
            own: cellValue(hexSpan),
            // Another field of the same color. A color that was picked here goes into the table first
            open: function (field) {
                if (hexInput.value !== startHex && !commit()) return;
                openColorPicker(swatchWrap, hexSpan.closest('tr').querySelector('[data-field="' + field + '"]'), colorId);
            },
            clear: function () { putValue(hexSpan, ''); openColorPicker(swatchWrap, hexSpan, colorId); }
        } }));

        // Position the popover below the swatch
        var rect = swatchWrap.getBoundingClientRect();
        pop.style.top  = (rect.bottom + window.scrollY + 6) + 'px';
        pop.style.left = (rect.left  + window.scrollX)     + 'px';

        // Flip up if not enough room below
        var popH = pop.offsetHeight || 300;
        if (rect.bottom + popH + 16 > window.innerHeight) {
            pop.style.top = (rect.top + window.scrollY - popH - 6) + 'px';
        }

        activePopover = pop;
    }

    // Swatch click — delegated so new color rows work automatically
    document.addEventListener('click', function (e) {
        var wrap = e.target.closest('.bnp-swatch-wrap');
        if (!wrap) return;
        e.stopPropagation();
        var hexSpan = wrap.parentElement.querySelector('[data-field]');
        var colorId = hexSpan ? hexSpan.dataset.id : null;
        if (hexSpan && colorId) openColorPicker(wrap, hexSpan, colorId);
    });

    /* ──────────────────────────────────────────────────
       FONT PREVIEW (Google Fonts)
    ────────────────────────────────────────────────── */

    var loadedFonts = {};
    var gotWeights  = {}; // Google fonts whose weights have arrived
    var allWeights  = [100, 200, 300, 400, 500, 600, 700, 800, 900];

    // short: only what a list of fonts needs. Google leaves out weights that a font does not have.
    function loadGoogleFont(family, short) {
        if (!family || family === '—' || loadedFonts[family] === 'all' || (short && loadedFonts[family])) return;
        // Only hit Google Fonts API for known Google Fonts — skip system/custom
        if (!googleFontSet[family]) return;
        loadedFonts[family] = short ? 'short' : 'all';

        var link = document.createElement('link');
        link.rel  = 'stylesheet';
        link.href = 'https://fonts.googleapis.com/css?family='
            + encodeURIComponent(family) + ':' + (short ? '400,700' : allWeights.join()) + '&display=swap';
        if (!short) link.onload = function () { gotWeights[family] = true; drawTicker(); };
        document.head.appendChild(link);
    }

    // The weights a font really has, or all nine where that cannot be known (fonts of the visitor's own computer)
    function weightsOf(family) {
        var has = {};
        if (!googleFontSet[family] || gotWeights[family]) document.fonts.forEach(function (face) {
            if (face.family.replace(/^["']|["']$/g, '') !== family) return;
            var range = face.weight.replace('normal', '400').replace('bold', '700').split(' ').map(Number);
            allWeights.forEach(function (w) { if (w >= range[0] && w <= (range[1] || range[0])) has[w] = true; });
        });
        var list = Object.keys(has).map(Number);
        return list.length ? list : allWeights;
    }

    // What was typed, moved to the closest weight the font has
    function realWeight(text, family) {
        var n = parseFloat(text);
        if (isNaN(n)) return text;
        return String(weightsOf(family).reduce(function (best, w) { return Math.abs(w - n) < Math.abs(best - n) ? w : best; }));
    }

    // The weight a browser takes when the wanted one is missing
    function nearestWeight(want, list) {
        var below = list.filter(function (w) { return w <= want; }).reverse();
        var above = list.filter(function (w) { return w >= want; });
        var mid   = want >= 400 && want <= 500 ? above.filter(function (w) { return w <= 500; }) : [];
        return mid.concat(want > 500 ? above.concat(below) : below.concat(above))[0];
    }

    // Quote a family name so names with digits or spaces work in CSS
    function cssFontName(name) {
        return '"' + name.replace(/["\\]/g, '\\$&') + '"';
    }

    function updatePreviewCell(row) {
        var preview = row.querySelector('.bnp-preview');
        if (!preview) return;

        var famSpan  = row.querySelector('[data-field="family"]');
        var fam      = famSpan ? famSpan.textContent.trim() : '';
        var styleTrig = row.querySelector('[data-field="style"]');
        var transTrig = row.querySelector('[data-field="transform"]');
        var decorTrig = row.querySelector('[data-field="decoration"]');
        var weightEl  = row.querySelector('[data-field="weight"][data-bp="desktop"]');

        var fontFamily  = (fam && fam !== '—') ? fam : 'inherit';
        var fontStyle   = styleTrig  ? (styleTrig.dataset.value  || '') : '';
        var fontTransform  = transTrig  ? (transTrig.dataset.value  || '') : '';
        var fontDecoration = decorTrig  ? (decorTrig.dataset.value  || '') : '';
        var fontWeight  = weightEl ? weightEl.textContent.trim() : '';

        preview.style.fontFamily    = fontFamily === 'inherit' ? fontFamily : cssFontName(fontFamily);
        preview.style.fontStyle     = fontStyle   || '';
        preview.style.fontWeight    = (fontWeight && fontWeight !== '—') ? fontWeight : '';
        preview.style.textTransform = fontTransform  || '';
        preview.style.textDecoration = fontDecoration || '';

        // Keep data attrs in sync for the modal
        preview.dataset.fontFamily    = (fam && fam !== '—') ? fam : '';
        preview.dataset.fontStyle     = fontStyle;
        preview.dataset.fontWeight    = (fontWeight && fontWeight !== '—') ? fontWeight : '';
        preview.dataset.fontTransform = fontTransform;
        preview.dataset.fontDecoration = fontDecoration;

        if (fam && fam !== '—') loadGoogleFont(fam);
    }

    var dots       = '<span class="bnp-dots" aria-hidden="true"><i></i><i></i><i></i></span>'; // inside a busy button
    var lessMotion = window.matchMedia('(prefers-reduced-motion: reduce)');

    /* ──────────────────────────────────────────────────
       UNSAVED EDITS, UNDO AND REDO IN THE TABLE
    ────────────────────────────────────────────────── */

    var stored = {};   // what Elementor has, per cell
    var last   = {};   // what the cell showed after the latest step
    var steps  = [];   // each step is a list of { el, from, to }
    var redos  = [];
    var typing = null; // the step that is being typed right now
    var batch  = null; // several cells changed at once, by the font window
    var replay = false;

    function cellKey(el) {
        return [el.dataset.type, el.dataset.id, el.dataset.field, el.dataset.bp || ''].join(':');
    }

    // '' for an empty cell, whatever it shows
    function cellValue(el) {
        var v = el.dataset.value !== undefined ? el.dataset.value : el.textContent.trim();
        return v === '\u2014' ? '' : v;
    }

    // Every row passes here once: on load, when added and after an undo in the history
    function initRow(row) {
        row.querySelectorAll('[data-field]').forEach(function (el) {
            stored[cellKey(el)] = last[cellKey(el)] = cellValue(el);
            if (el.classList.contains('bnp-own')) nameOwn(el);
        });
        var family = row.querySelector('[data-field="family"]');
        if (family) { family.setAttribute('contenteditable', 'false'); family.style.cursor = 'pointer'; }
        updatePreviewCell(row);
        placeWeights(row);
        ['size', 'weight', 'line_height', 'letter_spacing', 'word_spacing'].forEach(function (f) { trickle(row, f); });
        trickleExtras(row);
    }

    // The same for the values of add-ons: dataset.from is what applies while they are empty
    function trickleExtras(row) {
        var type = row.querySelector('.bnp-row-check').dataset.type;
        var cell = function (field) { return row.querySelector('[data-field="' + field + '"]'); };
        var set  = function (el, from) { if (from) el.dataset.from = from; else delete el.dataset.from; };
        var done = {};
        Object.keys(extras[type]).forEach(function (field) {
            var base = extras[type][field].for;
            if (!base) { // a color in its own column
                var el = cell(field), plain = cellValue(cell('value'));
                set(el, plain);
                el.title = plain && !cellValue(el) ? 'Not set here. ' + plain + ' is the normal color.' : '';
                el.parentElement.querySelector('.bnp-swatch-color').style.backgroundColor = cellValue(el) || plain;
                return;
            }
            if (done[base]) return;
            done[base] = true;
            var from = cellValue(cell(base));
            screens.forEach(function (s) {
                var name = extraOn(type, base, s.bp), own = name && cellValue(cell(name));
                if (name) set(cell(name), from);
                if (own && s.bp !== 'widescreen') from = own;
            });
        });
    }

    // The font a screen uses
    function familyOn(row, bp) {
        var name = extraOn('font', 'family', bp), el = name && row.querySelector('[data-field="' + name + '"]');
        return (el && (cellValue(el) || el.dataset.from)) || cellValue(row.querySelector('[data-field="family"]'));
    }

    // An empty cell shows in grey the value its screen takes from the next bigger one, down from desktop.
    // Widescreen, the only one above desktop, takes it from desktop.
    function trickle(row, field) {
        var cell = function (bp) { return row.querySelector('[data-field="' + field + '"][data-bp="' + bp + '"]'); };
        if (!cell('desktop')) return;
        var from = cellValue(cell('desktop')), source = 'Desktop';
        screens.forEach(function (s) {
            if (s.bp === 'desktop') return;
            var el = cell(s.bp);
            var own = cellValue(el);
            if (from) el.dataset.from = from; else delete el.dataset.from;
            if (!el.classList.contains('bnp-own')) el.title = from && !own ? 'Not set here. ' + from + ' comes from ' + source + '.' : '';
            if (own && s.bp !== 'widescreen') { from = own; source = s.label; }
        });
    }

    // Call after a cell was changed
    function markDirty(el) {
        noteStep(el);
        settleCell(el);
    }

    // Marks a cell as edited, or not if it is back at what is saved
    function settleCell(el) {
        var key  = cellKey(el);
        var cell = el.closest('td');
        if (el.classList.contains('bnp-own')) nameOwn(el);
        if (el.dataset.field === 'weight') paintCellTicker();
        if (el.dataset.type === 'font' && el.dataset.bp) trickle(el.closest('tr'), el.dataset.field);
        else trickleExtras(el.closest('tr'));
        if (cellValue(el) === stored[key]) {
            delete dirty[key];
            // The weight cell holds three values
            if (cell && !Array.from(cell.querySelectorAll('[data-field]')).some(function (c) { return dirty[cellKey(c)]; })) cell.classList.remove('is-dirty', 'is-invalid');
            syncSaveBar();
            return;
        }
        dirty[key] = {
            type:  el.dataset.type,
            id:    el.dataset.id,
            field: el.dataset.field,
            bp:    el.dataset.bp || 'desktop',
            value: el.dataset.value !== undefined ? el.dataset.value : el.textContent.trim()
        };
        if (cell) { cell.classList.add('is-dirty'); cell.classList.remove('is-invalid'); }
        showSaveBar();
    }

    // What the small screen icon beside a weight stands for
    function nameOwn(el) {
        var extra = extras[el.dataset.type][el.dataset.field];
        el.title = screens.filter(function (s) { return s.bp === (extra ? extra.bp : el.dataset.bp); })[0].label
            + ' ' + (extra ? extra.for.replace('value', 'color') : 'weight') + ' ' + el.textContent;
        el.setAttribute('aria-label', el.title);
    }

    function noteStep(el) {
        var key = cellKey(el), to = cellValue(el), from = last[key];
        last[key] = to;
        if (replay) return;
        redos = [];
        if (batch) { batch.push({ el: el, from: from, to: to }); return; }
        if (typing && typing[0].el === el) { typing[0].to = to; return; }
        var step = [{ el: el, from: from, to: to }];
        steps.push(step);
        if (steps.length > 500) steps.shift();
        if (el === document.activeElement) typing = step; // until the cell is left, this stays one step
    }

    // Leaving a cell ends its step. Nothing to undo if it was typed back.
    function endTyping() {
        if (typing && typing[0].from === typing[0].to) steps.splice(steps.indexOf(typing), 1);
        typing = null;
    }

    function putValue(el, value) {
        if (el.dataset.value !== undefined) {
            var option = (simpleOpts[el.dataset.field] || []).filter(function (o) { return o[0] === value; })[0];
            el.dataset.value = value;
            el.textContent   = option ? option[1] : (value || '\u2014');
        } else {
            var editing = el === document.activeElement;
            var text = el.childNodes.length === 1 && el.firstChild.nodeType === 3 && el.firstChild;
            if (text && value) text.data = value; // a new text node makes the browser restyle the whole table, too slow for the slider
            else el.textContent = value || (editing ? '' : '\u2014');
            if (el.dataset.field !== 'family') el.classList.toggle('bnp-val-empty', !value);
            if (editing) window.getSelection().selectAllChildren(el), window.getSelection().collapseToEnd();
        }
        markDirty(el);
        syncLooks(el);
    }

    // The preview letters and the color swatch follow the value
    function syncLooks(el) {
        var row = el.closest('tr');
        if (el.dataset.type === 'font') { updatePreviewCell(row); return; }
        if (el.dataset.field === 'value') row.querySelector('.bnp-swatch-color').style.backgroundColor = cellValue(el);
        trickleExtras(row);
    }

    function stepBack(redo) {
        endTyping();
        var stack = redo ? redos : steps, step;
        do { step = stack.pop(); } while (step && !step.some(function (c) { return c.el.isConnected; })); // skip deleted rows
        if (!step) {
            if (!redo) showToast('Nothing left to undo here. Saved changes are in History.');
            return;
        }
        replay = true;
        step.forEach(function (c) { if (c.el.isConnected) putValue(c.el, redo ? c.to : c.from); });
        replay = false;
        (redo ? steps : redos).push(step);

        var cell = step[0].el.closest('td');
        cell.scrollIntoView({ block: 'nearest', inline: 'nearest' });
        if (!lessMotion.matches) {
            step.forEach(function (c) { c.el.animate([{ transform: 'translateY(' + (redo ? 4 : -4) + 'px)', opacity: .3 }, {}], { duration: 260, easing: 'cubic-bezier(.16, 1, .3, 1)' }); });
        }
    }

    // Ctrl+Z, and Ctrl+Shift+Z or Ctrl+Y. Text fields and open windows keep the browser's own undo.
    document.addEventListener('keydown', function (e) {
        if (!(e.ctrlKey || e.metaKey) || e.altKey) return;
        var key = e.key.toLowerCase();
        if (key !== 'z' && key !== 'y') return;

        var inCell = e.target.closest('.bnp-globals [contenteditable="true"]');
        if (!inCell && (e.target.isContentEditable || e.target.matches('input:not([type="checkbox"]), textarea, select'))) return;
        if (document.querySelector('dialog[open], .bnp-color-popover, .bnp-font-dropdown')) return;
        if (Array.prototype.some.call(document.querySelectorAll('.bnp-font-modal'), function (m) { return m.offsetParent || m.getClientRects().length; })) return;

        var redo = key === 'y' || e.shiftKey;
        if (!document.querySelector('.bnp-globals')) { // a tab without a table: the add-on it belongs to can use the keys
            var free = document.dispatchEvent(new CustomEvent('binaryplane-gm:undo', { cancelable: true, detail: { redo: redo } }));
            if (!free) e.preventDefault();
            return;
        }
        e.preventDefault();
        stepBack(redo);
    });

    /* ──────────────────────────────────────────────────
       INLINE EDITING  (event-delegated so new rows work)
    ────────────────────────────────────────────────── */

    // The value an edit belongs to, and its table cell
    function valueFor(c) {
        return document.querySelector('[data-type="' + c.type + '"][data-id="' + CSS.escape(c.id) + '"][data-field="' + c.field + '"][data-bp="' + (c.bp === 'desktop' ? '' : c.bp) + '"]')
              || document.querySelector('[data-type="' + c.type + '"][data-id="' + CSS.escape(c.id) + '"][data-field="' + c.field + '"][data-bp="' + c.bp + '"]');
    }
    function cellFor(c) {
        var el = valueFor(c);
        return el ? el.closest('td') : null;
    }

    document.addEventListener('keydown', function (e) {
        if (e.target.getAttribute('contenteditable') !== 'true') return;
        if (e.key === 'Enter') { e.preventDefault(); e.target.blur(); }
    });

    document.addEventListener('paste', function (e) {
        if (e.target.getAttribute('contenteditable') !== 'true') return;
        e.preventDefault();
        var text = (e.clipboardData || window.clipboardData).getData('text/plain');
        document.execCommand('insertText', false, text.replace(/\n/g, ' '));
    });

    // When the user clicks into an empty "—" cell, clear the placeholder so they
    // can type straight away.  Keep bnp-val-empty on the element during editing
    // so styling stays consistent; it is resolved on blur.
    document.addEventListener('focusin', function (e) {
        if (e.target.getAttribute('contenteditable') !== 'true') return;
        var el = e.target;
        if (el.classList.contains('bnp-val-empty')) {
            el.textContent = '';
        }
    });

    // On blur: restore "—" + bnp-val-empty if nothing was typed; strip the class
    // when a real value exists.
    document.addEventListener('focusout', function (e) {
        if (e.target.getAttribute('contenteditable') !== 'true') return;
        var el   = e.target;
        var text = el.textContent.trim();
        if (!text || text === '—') {
            el.textContent = '—';
            el.classList.add('bnp-val-empty');
        } else {
            el.classList.remove('bnp-val-empty');
            if (el.dataset.field === 'weight' && typing) { // only after a change made here
                var row = el.closest('tr');
                var fit = realWeight(text, familyOn(row, el.dataset.bp));
                if (fit !== text) { putValue(el, fit); updatePreviewCell(row); }
            }
        }
        endTyping();
    });

    // Weights are whole numbers: nothing but digits can be typed or pasted
    document.addEventListener('beforeinput', function (e) {
        if (e.target.dataset && e.target.dataset.field === 'weight' && /\D/.test(e.data || '')) e.preventDefault();
    });

    document.addEventListener('input', function (e) {
        if (e.target.getAttribute('contenteditable') !== 'true' || !e.target.dataset.field) return; // not the font window's sample text
        var el = e.target;
        // Remove the empty-placeholder class as soon as the user types something real
        if (el.textContent.trim()) {
            el.classList.remove('bnp-val-empty');
        }
        markDirty(el);
        syncLooks(el);
    });

    /* ──────────────────────────────────────────────────
       SIMPLE DROPDOWN  (style / transform / decoration)
    ────────────────────────────────────────────────── */

    var simpleOpts = {
        style:      [['', '—'], ['normal', 'Normal'], ['italic', 'Italic'], ['oblique', 'Oblique']],
        transform:  [['', '—'], ['none', 'None'], ['capitalize', 'Capitalize'], ['uppercase', 'Uppercase'], ['lowercase', 'Lowercase']],
        decoration: [['', '—'], ['none', 'None'], ['underline', 'Underline'], ['overline', 'Overline'], ['line-through', 'Line-through']]
    };

    var activeSimpleDrop = null;

    function closeSimpleDropdown() {
        if (!activeSimpleDrop) return;
        activeSimpleDrop.el.remove();
        document.removeEventListener('keydown', activeSimpleDrop.onKey, true);
        activeSimpleDrop.trigger.classList.remove('is-open');
        activeSimpleDrop = null;
    }

    document.addEventListener('click', function (e) {
        if (activeSimpleDrop && !activeSimpleDrop.el.contains(e.target) && !e.target.closest('.bnp-select-trigger')) {
            closeSimpleDropdown();
        }
    });

    function openSimpleDropdown(trigger) {
        closeSimpleDropdown();
        var field = trigger.dataset.field;
        var opts  = simpleOpts[field];
        if (!opts) return;

        var cur  = trigger.dataset.value || '';
        var drop = document.createElement('div');
        drop.className = 'bnp-ui bnp-simple-dropdown';

        opts.forEach(function (o) {
            var item = document.createElement('div');
            item.className = 'bnp-sd-item' + (o[0] === cur ? ' is-active' : '');
            item.textContent = o[1];
            item.addEventListener('mousedown', function (e) {
                e.preventDefault();
                pick(o);
            });
            drop.appendChild(item);
        });

        function pick(o) {
            trigger.textContent  = o[1];
            trigger.dataset.value = o[0];
            markDirty(trigger);
            closeSimpleDropdown();
            var row = trigger.closest('tr');
            if (row) updatePreviewCell(row);
        }

        // Arrow keys move the mark, Enter takes it, Escape closes
        var mark = Math.max(0, opts.findIndex(function (o) { return o[0] === cur; }));
        function onKey(e) {
            var step = { ArrowDown: 1, ArrowUp: -1 }[e.key];
            if (e.key === 'Tab') closeSimpleDropdown();
            if (!step && e.key !== 'Enter' && e.key !== 'Escape') return;
            e.preventDefault();
            e.stopPropagation();
            if (e.key === 'Escape') closeSimpleDropdown();
            else if (e.key === 'Enter') pick(opts[mark]);
            else showMark((mark + step + opts.length) % opts.length);
        }
        function showMark(i) {
            drop.children[mark].classList.remove('is-marked');
            mark = i;
            drop.children[mark].classList.add('is-marked');
        }
        showMark(mark);
        document.addEventListener('keydown', onKey, true);

        document.body.appendChild(drop);
        var rect  = trigger.getBoundingClientRect();
        var dropH = drop.offsetHeight || 180;
        drop.style.left = (rect.left + window.scrollX) + 'px';
        drop.style.top  = (rect.bottom + dropH + 8 > window.innerHeight)
            ? (rect.top  + window.scrollY - dropH - 4) + 'px'
            : (rect.bottom + window.scrollY + 4) + 'px';

        trigger.classList.add('is-open');
        activeSimpleDrop = { el: drop, trigger: trigger, onKey: onKey };
    }

    document.addEventListener('click', function (e) {
        var trigger = e.target.closest('.bnp-select-trigger');
        if (!trigger) return;
        e.stopPropagation();
        if (activeSimpleDrop && activeSimpleDrop.trigger === trigger) {
            closeSimpleDropdown();
            return;
        }
        openSimpleDropdown(trigger);
    });

    document.querySelectorAll('.bnp-globals tbody tr').forEach(initRow);

    /* ──────────────────────────────────────────────────
       SAVE BAR
    ────────────────────────────────────────────────── */

    var saveMsg = document.getElementById('bnp-save-bar-msg');
    var savedTimer;

    // state: '' (buttons), 'saving' (dots), 'saved' (tick) or 'problem' (reason and buttons)
    function setSaveState(state, text) {
        saveBar.dataset.state  = state;
        saveStatus.textContent = text || '';
    }

    function showSaveBar() {
        var n = Object.keys(dirty).length;
        saveMsg.textContent = n + ' unsaved change' + (n !== 1 ? 's' : '');
        if (saveBar.dataset.state !== 'saving') setSaveState('');
        saveBar.classList.add('is-visible');
    }

    function hideSaveBar() { saveBar.classList.remove('is-visible'); }

    // After rows are deleted, their edits no longer count
    function syncSaveBar() {
        if (Object.keys(dirty).length) showSaveBar();
        else if (saveBar.dataset.state !== 'saving') hideSaveBar(); // a running save still has to say how it went
    }

    saveBtn.addEventListener('click', function () {
        saveBtn.disabled = true;
        setSaveState('saving', 'Saving\u2026');

        // Edits made while the request is running stay unsaved
        var sent    = Object.assign({}, dirty);
        var changes = { fonts: [], colors: [] };
        Object.values(sent).forEach(function (c) {
            if (c.type === 'font')  changes.fonts.push(c);
            if (c.type === 'color') changes.colors.push(c);
        });

        var form = new FormData();
        form.append('action',  'binaryplane_gm_save_globals');
        form.append('nonce',   nonce);
        form.append('changes', JSON.stringify(changes));

        fetch(ajaxUrl, { method: 'POST', body: form })
            .then(function (r) { return r.json(); })
            .then(function (res) {
                saveBtn.disabled = false;
                if (res.success) {
                    var refused = (res.data.rejected || []).concat(res.data.missing || []);
                    var refusedCells = refused.map(cellFor);

                    Object.keys(sent).forEach(function (k) {
                        var el = valueFor(sent[k]), td = cellFor(sent[k]);
                        if (refusedCells.indexOf(td) !== -1) return;
                        stored[k] = sent[k].value === '\u2014' ? '' : sent[k].value;
                        if (el) settleCell(el); // stays marked if it was edited again meanwhile
                        else delete dirty[k];
                    });
                    refusedCells.forEach(function (td) { if (td) td.classList.add('is-invalid'); });

                    if (refused.length) {
                        setSaveState('problem', (res.data.missing || []).length
                            ? 'Some items no longer exist in Elementor. Reload the page.'
                            : 'Saved, except ' + refused.length + ' value' + (refused.length !== 1 ? 's' : '') + ' that ' + (refused.length !== 1 ? 'are' : 'is') + ' not valid CSS');
                        return;
                    }
                    if (Object.keys(dirty).length) { setSaveState(''); showSaveBar(); return; }

                    setSaveState('saved', 'Saved');
                    clearTimeout(savedTimer); // of a save just before this one
                    savedTimer = setTimeout(function () { if (saveBar.dataset.state === 'saved') hideSaveBar(); }, 2200);
                } else {
                    setSaveState('problem', res.data || 'Could not save');
                }
            })
            .catch(function () {
                saveBtn.disabled = false;
                setSaveState('problem', 'Could not reach the site. Try again.');
            });
    });

    discardBtn.addEventListener('click', function () {
        askFirst({ title: 'Discard all unsaved changes?', text: 'The table goes back to what is saved in Elementor. Ctrl+Z brings your changes back.', yes: 'Discard' }).then(function (sure) {
            if (!sure) return;
            endTyping();
            batch = []; // one step, so Ctrl+Z brings all the edits back
            Object.values(dirty).forEach(function (c) {
                var td = cellFor(c), el = td && td.querySelector('[data-field]');
                if (el) putValue(el, stored[cellKey(el)]);
            });
            if (batch.length) steps.push(batch);
            batch = null;
        });
    });

    /* ──────────────────────────────────────────────────
       EXPORT MENU
    ────────────────────────────────────────────────── */

    // A button that opens the menu beside it. Escape, a click elsewhere or on closeOn closes it.
    function dropdownMenu(btn, closeOn, onOpen) {
        if (!btn) return;
        var wrap = btn.closest('.bnp-dropdown-wrap');
        var open = function (yes) {
            wrap.classList.toggle('is-open', yes);
            btn.setAttribute('aria-expanded', yes);
            if (yes && onOpen) onOpen(wrap);
        };
        btn.addEventListener('click', function () { open(!wrap.classList.contains('is-open')); });
        document.addEventListener('click', function (e) {
            if (!wrap.contains(e.target) || (closeOn && e.target.closest(closeOn))) open(false);
        });
        document.addEventListener('keydown', function (e) {
            if (e.key !== 'Escape' || !wrap.classList.contains('is-open')) return;
            open(false);
            btn.focus();
        });
    }

    dropdownMenu(document.getElementById('bnp-export-btn'), '.bnp-export-menu a', function (wrap) {
        wrap.querySelector('.bnp-export-unsaved').hidden = !Object.keys(dirty).length; // the file is made from what is saved
    });
    dropdownMenu(document.getElementById('bnp-show-btn'));

    /* ──────────────────────────────────────────────────
       IMPORT
    ────────────────────────────────────────────────── */

    var importBtn     = document.getElementById('bnp-import-btn');
    var importFile    = document.getElementById('bnp-import-file');
    var importBar     = document.getElementById('bnp-import-bar');
    var importName    = document.getElementById('bnp-import-filename');
    var importInfo    = document.getElementById('bnp-import-info');
    var importStatus  = document.getElementById('bnp-import-status');
    var importConfirm = document.getElementById('bnp-import-confirm');
    var importCancel  = document.getElementById('bnp-import-cancel');

    var pendingImport = null; // { content, format, preview }

    if (importBtn) {
        importBtn.addEventListener('click', function () { importFile.click(); });
    }

    if (importFile) {
        importFile.addEventListener('change', function () {
            var file = importFile.files[0];
            if (!file) return;

            if (file.size > 2097152) { showToast('This file is too large. The limit is 2 MB.', true); importFile.value = ''; return; }

            var format = /\.csv$/i.test(file.name) ? 'csv' : 'json';
            var reader = new FileReader();

            reader.onload = function (e) {
                // Older spreadsheet programs save CSV in the Windows encoding, not UTF-8
                var content;
                try { content = new TextDecoder('utf-8', { fatal: true }).decode(e.target.result); }
                catch (err) { content = new TextDecoder('windows-1252').decode(e.target.result); }

                // Quick client-side peek for preview info
                var preview = bnpPreviewImport(content, format);

                pendingImport = { content: content, format: format };

                importBar.style.display = 'flex';
                importName.textContent  = file.name;
                importInfo.textContent  = preview;
                importStatus.textContent = '';
                importStatus.className  = '';
                importConfirm.style.display = 'inline-flex';
            };

            reader.readAsArrayBuffer(file);
            importFile.value = ''; // reset so same file can be re-selected
        });
    }

    function bnpPreviewImport(content, format) {
        try {
            if (format === 'json') {
                var data = JSON.parse(content);
                var type   = data.bnp_type || 'all';
                var fonts  = data.fonts  ? Object.keys(data.fonts).length  : 0;
                var colors = data.colors ? Object.keys(data.colors).length : 0;
                var parts  = [];
                if (type !== 'colors' && fonts)  parts.push(fonts  + ' font style' + (fonts  !== 1 ? 's' : ''));
                if (type !== 'fonts'  && colors) parts.push(colors + ' color'      + (colors !== 1 ? 's' : ''));
                return parts.length ? '\u2014 ' + parts.join(', ') : '\u2014 No data detected';
            }
            if (format === 'csv') {
                var lines   = content.split(/\r?\n/).filter(function(l){ return l.trim(); });
                var fonts   = lines.filter(function(l){ return /^\"?bnp_type:fonts/.test(l); }).length;
                var colors  = lines.filter(function(l){ return /^\"?bnp_type:colors/.test(l); }).length;
                var parts   = [];
                if (fonts)  parts.push('font styles');
                if (colors) parts.push('colors');
                return parts.length ? '\u2014 Contains: ' + parts.join(' + ') : '\u2014 Format unrecognized';
            }
        } catch (e) { return '\u2014 Could not read file'; }
        return '';
    }

    if (importConfirm) {
        importConfirm.addEventListener('click', function () {
            if (!pendingImport) return;

            importConfirm.disabled = true;
            importStatus.className = '';
            importStatus.textContent = 'Importing\u2026';

            var form = new FormData();
            form.append('action',  'binaryplane_gm_import_globals');
            form.append('nonce',   nonce);
            form.append('content', pendingImport.content);
            form.append('format',  pendingImport.format);

            fetch(ajaxUrl, { method: 'POST', body: form })
                .then(function (r) { return r.json(); })
                .then(function (res) {
                    importConfirm.disabled = false;
                    if (res.success) {
                        importStatus.className  = 'is-success';
                        importStatus.textContent = res.data.message;
                        importConfirm.style.display = 'none';
                        pendingImport = null;
                        // Reload after short delay so table reflects changes
                        setTimeout(function () { location.reload(); }, 1800);
                    } else {
                        importStatus.className  = 'is-error';
                        importStatus.textContent = res.data || 'Import failed';
                    }
                })
                .catch(function () {
                    importConfirm.disabled = false;
                    importStatus.className  = 'is-error';
                    importStatus.textContent = 'Could not reach the site. Try again.';
                });
        });
    }

    if (importCancel) {
        importCancel.addEventListener('click', function () {
            pendingImport = null;
            importBar.style.display = 'none';
            importConfirm.style.display = 'none';
        });
    }

    window.addEventListener('beforeunload', function (e) {
        if (Object.keys(dirty).length > 0) { e.preventDefault(); e.returnValue = ''; }
    });

    /* ──────────────────────────────────────────────────
       FONT FAMILY DROPDOWN
    ────────────────────────────────────────────────── */

    // Grouped fonts from PHP: { custom: [], system: [], google: [] }
    var fontGroups = bnpData.fonts || {};

    // All fonts as grouped array for the dropdown: [{ label, fonts[] }]
    var dropdownGroups = [
        { label: 'Custom Fonts',  key: 'custom', fonts: fontGroups.custom || [] },
        { label: 'System Fonts',  key: 'system', fonts: fontGroups.system || [] },
        { label: 'Google Fonts',  key: 'google', fonts: fontGroups.google || [] },
    ].filter(function (g) { return g.fonts.length > 0; });

    var activeFontDrop = null;

    function closeFontDropdown() {
        if (activeFontDrop) {
            activeFontDrop.remove();
            activeFontDrop = null;
        }
    }

    document.addEventListener('click', function (e) {
        if (activeFontDrop && !activeFontDrop.contains(e.target) && !e.target.closest('[data-field="family"]')) {
            closeFontDropdown();
        }
    });

    // Fills a scrolling box with the font names that match a search. There can be 1500 of them, so only the
    // rows in sight exist, and only their fonts are loaded. An empty search opens at the current font.
    // The arrow keys move through the names while typing goes on in the input; Enter takes the marked one.
    function fontList(box, input, current, makeRow, pick) {
        var ROW = 38, HEAD = 34; // heights in px
        var rows = [], mark = -1, loading, searching;

        box.addEventListener('scroll', draw);
        box.addEventListener('mousedown', function (e) {
            e.preventDefault(); // the input keeps the focus
            var row = rows.filter(function (r) { return r.el && r.el.contains(e.target); })[0];
            if (row) pick(row.font);
        });

        box.id = box.id || 'bnp-font-list';
        box.setAttribute('role', 'listbox');
        input.setAttribute('role', 'combobox');
        input.setAttribute('aria-expanded', 'true');
        input.setAttribute('aria-controls', box.id);
        input.setAttribute('aria-autocomplete', 'list');

        input.addEventListener('input', function () {
            clearTimeout(searching);
            searching = setTimeout(search, 100);
        });
        input.addEventListener('keydown', function (e) {
            var step = { ArrowDown: 1, ArrowUp: -1, PageDown: 7, PageUp: -7 }[e.key];
            if ((!step && e.key !== 'Enter') || !box.offsetParent || e.isComposing) return;
            e.preventDefault();
            if (searching) search(); // Enter right after typing: look first
            if (e.key === 'Enter') {
                if (rows[mark]) pick(rows[mark].font);
                return;
            }
            if (!rows.length) return;
            // One step past the end starts over at the other end
            var to = Math.abs(step) === 1 ? (mark + step + rows.length) % rows.length : Math.max(0, Math.min(rows.length - 1, mark + step));
            if (mark < 0) to = 0;
            moveTo(to);
        });

        function search() {
            clearTimeout(searching);
            searching = 0;
            show(input.value.trim());
        }

        function moveTo(i) {
            mark = i;
            var top = rows[i].top, first = rows[i].at === HEAD; // the first of a group brings its group name along
            if (top - HEAD < box.scrollTop) box.scrollTop = first ? top - HEAD : top - HEAD - 6;
            else if (top + ROW + 12 > box.scrollTop + box.clientHeight) box.scrollTop = top + ROW + 12 - box.clientHeight;
            draw();
        }

        return show;

        function show(query) {
            var q = query.toLowerCase(), top = 0;
            clearTimeout(searching);
            searching = 0;
            rows = [];
            mark = -1;
            input.removeAttribute('aria-activedescendant');
            box.textContent = '';
            dropdownGroups.forEach(function (g) {
                var names = q ? g.fonts.filter(function (f) { return f.toLowerCase().indexOf(q) !== -1; }) : g.fonts;
                if (!names.length) return;
                var group = make('div', 'bnp-fd-group');
                group.style.height = HEAD + names.length * ROW + 'px';
                group.appendChild(make('div', 'bnp-fd-group-header', g.label));
                box.appendChild(group);
                names.forEach(function (f, i) { rows.push({ font: f, group: group, at: HEAD + i * ROW, top: top + HEAD + i * ROW }); });
                top += HEAD + names.length * ROW;
            });
            if (!rows.length) { box.appendChild(make('div', 'bnp-fd-empty', 'No fonts match \u201c' + query + '\u201d')); return; }

            // A search marks its best match: the exact name, else one that starts like it, else the first
            var fits = function (test) { return rows.findIndex(function (row) { return test(row.font.toLowerCase()); }); };
            mark = q ? fits(function (f) { return f === q; }) : rows.findIndex(function (row) { return row.font === current(); });
            if (q && mark < 0) mark = Math.max(0, fits(function (f) { return f.indexOf(q) === 0; }));
            box.scrollTop = mark < 0 ? 0 : q ? Math.max(0, rows[mark].top + ROW + 12 - box.clientHeight) : rows[mark].top - (box.clientHeight - ROW) / 2;
            draw();
        }

        function draw() {
            var from = box.scrollTop - ROW * 5, to = box.scrollTop + box.clientHeight + ROW * 5;
            rows.forEach(function (row, i) {
                var near = row.top > from && row.top < to;
                if (!near && row.el) { row.el.remove(); row.el = null; }
                if (!near) return;
                if (!row.el) {
                    row.el = makeRow(row.font);
                    row.el.id = box.id + '-' + i;
                    row.el.setAttribute('role', 'option');
                    row.el.style.top = row.at + 'px';
                    if (row.font === current()) row.el.classList.add('is-active');
                    row.group.appendChild(row.el);
                }
                row.el.classList.toggle('is-marked', i === mark);
                row.el.setAttribute('aria-selected', i === mark);
                if (i === mark) input.setAttribute('aria-activedescendant', row.el.id);
            });
            // Not for fonts that only fly past
            clearTimeout(loading);
            loading = setTimeout(function () {
                rows.forEach(function (row) { if (row.el) loadGoogleFont(row.font, true); });
            }, 90);
        }
    }

    function openFontDropdown(familySpan) {
        closeFontDropdown();

        var current = familySpan.textContent.trim();

        var drop = document.createElement('div');
        drop.className = 'bnp-ui bnp-font-dropdown';
        drop.innerHTML =
            '<input class="bnp-fd-search" type="text" placeholder="Search fonts\u2026" autocomplete="off">' +
            '<div class="bnp-fd-list"></div>';

        var searchInput   = drop.querySelector('.bnp-fd-search');
        var list          = drop.querySelector('.bnp-fd-list');
        var fonts = fontList(list, searchInput, function () { return current; }, function (name) {
            var item = make('div', 'bnp-fd-item');
            var prev = make('span', 'bnp-fd-preview', 'Aa');
            prev.style.fontFamily = cssFontName(name);
            item.appendChild(prev);
            item.appendChild(make('span', 'bnp-fd-name', name));
            return item;
        }, function (name) {
            applyFont(familySpan, name);
            closeFontDropdown();
        });

        searchInput.addEventListener('keydown', function (e) {
            if (e.key !== 'Escape' && e.key !== 'Tab') return;
            e.stopPropagation();
            closeFontDropdown();
        });

        document.body.appendChild(drop);

        var rect = familySpan.getBoundingClientRect();
        drop.style.top  = (rect.bottom + window.scrollY + 4) + 'px';
        drop.style.left = (rect.left   + window.scrollX)     + 'px';

        var dropH = 320;
        if (rect.bottom + dropH + 8 > window.innerHeight) {
            drop.style.top = (rect.top + window.scrollY - dropH - 4) + 'px';
        }

        searchInput.focus();
        activeFontDrop = drop;

        fonts(''); // everything, no typing required
    }

    function applyFont(familySpan, fontName) {
        familySpan.textContent = fontName;
        markDirty(familySpan);

        var row = familySpan.closest('tr');
        if (row) updatePreviewCell(row);
    }

    // Family click — delegated so new font rows work automatically
    document.addEventListener('click', function (e) {
        var span = e.target.closest('[data-field="family"]');
        if (!span) return;
        e.stopPropagation();
        if (activeFontDrop) { closeFontDropdown(); return; }
        openFontDropdown(span);
    });

    /* ──────────────────────────────────────────────────
       CHECKBOX SELECTION + BULK DELETE
    ────────────────────────────────────────────────── */

    var bulkBar    = document.getElementById('bnp-bulk-bar');
    var bulkCount  = document.getElementById('bnp-bulk-count');
    var bulkDelete = document.getElementById('bnp-bulk-delete');
    var bulkCancel = document.getElementById('bnp-bulk-cancel');
    var checkAll   = document.getElementById('bnp-check-all');

    // Drop unsaved edits of a deleted item
    function forgetEdits(id) {
        Object.keys(dirty).forEach(function (k) {
            if (dirty[k].id === id) delete dirty[k];
        });
    }

    function getChecked() {
        return Array.from(document.querySelectorAll('.bnp-row-check:checked'));
    }

    function syncBulkBar() {
        var checked = getChecked();
        var n = checked.length;
        if (!bulkBar) return;
        if (n > 0) {
            bulkBar.classList.add('is-visible');
            bulkCount.textContent = n + ' item' + (n !== 1 ? 's' : '') + ' selected';
        } else {
            bulkBar.classList.remove('is-visible');
        }
        // Sync select-all indeterminate state
        if (checkAll) {
            var total = document.querySelectorAll('.bnp-row-check:not(:disabled)').length;
            checkAll.indeterminate = (n > 0 && n < total);
            checkAll.checked = (n === total && total > 0);
        }
    }

    // Select-all toggle
    if (checkAll) {
        checkAll.addEventListener('change', function () {
            document.querySelectorAll('.bnp-row-check:not(:disabled)').forEach(function (cb) {
                cb.checked = checkAll.checked;
                cb.closest('tr').classList.toggle('is-selected', checkAll.checked);
            });
            syncBulkBar();
        });
    }

    // Individual row checkbox — delegated (covers dynamically added rows)
    document.addEventListener('change', function (e) {
        if (!e.target.classList.contains('bnp-row-check')) return;
        e.target.closest('tr').classList.toggle('is-selected', e.target.checked);
        syncBulkBar();
    });

    // Cancel selection
    if (bulkCancel) {
        bulkCancel.addEventListener('click', function () {
            document.querySelectorAll('.bnp-row-check').forEach(function (cb) {
                cb.checked = false;
                cb.closest('tr').classList.remove('is-selected');
            });
            if (checkAll) { checkAll.checked = false; checkAll.indeterminate = false; }
            syncBulkBar();
        });
    }

    // Bulk delete
    if (bulkDelete) {
        bulkDelete.addEventListener('click', function () {
            var checked = getChecked();
            if (!checked.length) return;

            var names = checked.map(function (cb) {
                var row = cb.closest('tr');
                var nameEl = row.querySelector('[data-field="name"]');
                return nameEl ? nameEl.textContent.trim() : cb.dataset.id;
            });

            askFirst({
                title: 'Delete ' + checked.length + ' item' + (checked.length !== 1 ? 's' : '') + '?',
                text:  'Pages that use ' + (checked.length !== 1 ? 'them' : 'it') + ' lose that style. You can bring ' + (checked.length !== 1 ? 'them' : 'it') + ' back from History.',
                list:  names,
                yes:   'Delete'
            }).then(function (sure) { if (sure) deleteRows(checked, true); });
        });
    }

    // The rows pulse while the site works, and the button too if it was used
    function deleteRows(checks, byButton) {
        var rows = checks.map(function (cb) { return cb.closest('tr'); });
        var ids  = checks.map(function (cb) { return cb.dataset.id; });
        busy(true);

        // One request for all of them: parallel requests would overwrite each other
        var form = new FormData();
        form.append('action', 'binaryplane_gm_delete_global');
        form.append('nonce',  nonce);
        form.append('type',   checks[0].dataset.type);
        form.append('ids',    JSON.stringify(ids));

        fetch(ajaxUrl, { method: 'POST', body: form }).then(function (r) { return r.json(); }).then(function (res) {
            var deleted = res.success ? res.data.deleted : [];
            var gone = rows.filter(function (row, i) { return deleted.indexOf(ids[i]) !== -1; });
            deleted.forEach(forgetEdits);
            if (!res.success) showToast(res.data || 'Could not delete', true);
            rows.forEach(function (row) { if (gone.indexOf(row) === -1) row.classList.remove('bnp-deleting'); });
            // They no longer count as ticked, so the bar leaves together with them
            gone.forEach(function (row) { var cb = row.querySelector('.bnp-row-check'); cb.checked = false; cb.disabled = true; });
            syncBulkBar();
            syncSaveBar();
            sendOff(gone, function () { syncCount(); syncBulkBar(); });
            setTimeout(function () { busy(false, true); }, lessMotion.matches ? 0 : 300); // once the bar has faded
        }).catch(function () {
            busy(false);
            showToast('Could not reach the site. Try again.', true);
        });

        function busy(on, keepRows) {
            if (!keepRows) rows.forEach(function (r) { r.classList.toggle('bnp-deleting', on); });
            if (!byButton) return;
            bulkDelete.classList.toggle('is-busy', on);
            bulkDelete.disabled = bulkCancel.disabled = on;
            if (on) {
                bulkDelete.insertAdjacentHTML('beforeend', dots);
                bulkCount.textContent = 'Deleting ' + rows.length + ' item' + (rows.length !== 1 ? 's' : '') + '\u2026';
            } else {
                bulkDelete.querySelector('.bnp-dots').remove();
                if (!keepRows) syncBulkBar();
            }
        }
    }

    // The export menu shows the same numbers as the tabs
    function syncExportCounts() {
        ['fonts', 'colors'].forEach(function (what, i) {
            document.querySelector('.bnp-export-menu [data-count="' + what + '"]').textContent = document.querySelectorAll('.bnp-tab .bnp-badge')[i].textContent;
        });
    }

    function syncCount() {
        var badge = document.querySelector('.bnp-tab[aria-current] .bnp-badge, .bnp-tab.is-active .bnp-badge');
        if (!badge) return;
        badge.textContent = document.querySelectorAll('.bnp-globals tbody tr').length;
        syncExportCounts();
    }

    // Deleted rows blur away to the right, cell after cell, then the rows below glide up into their place
    function sendOff(rows, done) {
        if (!rows.length || lessMotion.matches) { rows.forEach(function (r) { r.remove(); }); done(); return; }

        var seen = rows.filter(inView);
        var wait = 0;
        seen.forEach(function (row, r) {
            // Blurring each cell gets heavy with many rows: then a row leaves in one piece
            var parts = seen.length > 4 ? [row] : Array.prototype.filter.call(row.cells, function (td) { return td.offsetWidth; });
            parts.forEach(function (part, c) {
                var delay = Math.min(r * 45 + c * 14, 240);
                wait = Math.max(wait, delay + 300);
                part.animate([
                    { opacity: 1, filter: 'blur(0)', transform: 'none' },
                    { opacity: 0, filter: 'blur(8px)', transform: 'translateX(28px)' }
                ], { duration: 300, delay: delay, easing: 'cubic-bezier(.4, 0, .7, .2)', fill: 'forwards' });
            });
        });
        setTimeout(closeGap, wait);

        function closeGap() {
            var body = rows[0].parentNode;
            if (!body) { done(); return; } // the table was refreshed meanwhile
            var wrap   = body.closest('.bnp-table-wrap');
            var height = wrap.offsetHeight;
            var stay   = Array.prototype.filter.call(body.rows, function (row) { return rows.indexOf(row) === -1; });
            var before = stay.map(function (row) { return row.getBoundingClientRect().top; });
            rows.forEach(function (row) { row.remove(); });

            var move = { duration: 420, easing: 'cubic-bezier(.16, 1, .3, 1)' };
            stay.forEach(function (row, i) {
                var by = before[i] - row.getBoundingClientRect().top;
                if (by && inView(row)) row.animate([{ transform: 'translateY(' + by + 'px)' }, { transform: 'none' }], move);
            });
            wrap.style.overflowY = 'hidden'; // no scrollbar while the rows are still below the edge
            wrap.animate([{ height: height + 'px' }, { height: wrap.offsetHeight + 'px' }], move);
            setTimeout(function () { wrap.style.overflowY = ''; }, move.duration);
            done();
        }

        function inView(row) {
            var box = row.getBoundingClientRect();
            return box.bottom > 0 && box.top < window.innerHeight;
        }
    }

    /* ──────────────────────────────────────────────────
       INLINE ADD ROW  (no page reload)
    ────────────────────────────────────────────────── */

    function escH(s) {
        return String(s)
            .replace(/&/g, '&amp;').replace(/</g, '&lt;')
            .replace(/>/g, '&gt;').replace(/"/g, '&quot;');
    }

    // One value for a style attribute: nothing that could start another property
    function cssValue(s) { return escH(String(s).split(/[;{}]/)[0]); }

    // As binaryplane_gm_own_icons() in page.php
    function ownIcons(type, id, base, d) {
        var html = '';
        screens.forEach(function (s) {
            var f = extraOn(type, base, s.bp);
            if (f) html += '<span role="button" tabindex="0" spellcheck="false" class="bnp-own dashicons ' + s.icon + (d[f] ? '' : ' bnp-val-empty') + '" data-type="' + type + '" data-id="' + escH(id) + '" data-field="' + escH(f) + '" data-bp="">' + escH(d[f] || '\u2014') + '</span>';
        });
        return html && '<span class="bnp-owns bnp-owns--beside">' + html + '</span>';
    }

    function buildFontRow(id, d) {
        d = d || {};
        var rFields = ['size', 'line_height', 'letter_spacing', 'word_spacing'];
        var eH = escH(id);
        var ce = 'contenteditable="true" spellcheck="false"';
        var da = 'data-type="font" data-id="' + eH + '"';
        var fam = (d.family && d.family !== '—') ? d.family : '';
        var weight = (d.desktop && d.desktop.weight && d.desktop.weight !== '—') ? d.desktop.weight : '';

        function fv(v) { return (!v || v === '—') ? '—' : v; }
        function ec(v) { return (!v || v === '—') ? ' class="bnp-val-empty"' : ''; }

        var html = '<tr class="bnp-font-row" data-new-row="1">';
        html += '<td class="col-check"><input type="checkbox" class="bnp-row-check" data-type="font" data-id="' + eH + '"></td>';
        var previewStyle = 'font-family:' + escH(fam ? cssFontName(fam) : 'inherit') + ';';
        if (d.style      && d.style      !== '—') previewStyle += 'font-style:'      + cssValue(d.style)      + ';';
        if (weight) previewStyle += 'font-weight:' + cssValue(weight) + ';';
        if (d.transform  && d.transform  !== '—') previewStyle += 'text-transform:'  + cssValue(d.transform)  + ';';
        if (d.decoration && d.decoration !== '—') previewStyle += 'text-decoration:' + cssValue(d.decoration) + ';';
        html += '<td class="col-preview"><button class="bnp-preview" type="button" title="Open this font" style="' + previewStyle + '" data-font-family="' + escH(fam) + '" data-font-label="' + escH(d.label || '') + '" data-font-style="' + escH(d.style || '') + '" data-font-transform="' + escH(d.transform || '') + '" data-font-decoration="' + escH(d.decoration || '') + '" data-font-weight="' + escH(weight) + '" data-font-size="' + escH((d.desktop && d.desktop.size) || '') + '">Aa</button></td>';
        html += '<td class="col-name"><span ' + ce + ' ' + da + ' data-field="name" data-bp="">' + escH(d.label || 'New Font Style') + '</span></td>';
        html += '<td class="col-id"><span class="bnp-id">' + eH + '</span></td>';
        html += '<td><span ' + ce + ' ' + da + ' data-field="family" data-bp="">' + escH(fam || '—') + '</span>' + ownIcons('font', id, 'family', d) + '</td>';
        var buildFlatOpts = {
            style:      [['', '\u2014'], ['normal', 'Normal'], ['italic', 'Italic'], ['oblique', 'Oblique']],
            transform:  [['', '\u2014'], ['none', 'None'], ['capitalize', 'Capitalize'], ['uppercase', 'Uppercase'], ['lowercase', 'Lowercase']],
            decoration: [['', '\u2014'], ['none', 'None'], ['underline', 'Underline'], ['overline', 'Overline'], ['line-through', 'Line-through']]
        };
        ['style', 'transform', 'decoration'].forEach(function (f) {
            var cur   = (d[f] && d[f] !== '\u2014') ? d[f] : '';
            var entry = buildFlatOpts[f].find(function (o) { return o[0] === cur; }) || ['', '\u2014'];
            html += '<td><span class="bnp-select-trigger" ' + da + ' data-field="' + f + '" data-bp="" data-value="' + escH(cur) + '">' + escH(entry[1]) + '</span>' + ownIcons('font', id, f, d) + '</td>';
        });
        html += '<td class="col-weight"><span ' + ce + ' ' + da + ' data-field="weight" data-bp="desktop"' + ec(weight) + '>' + escH(fv(weight)) + '</span><span class="bnp-owns">';
        screens.forEach(function (s) {
            if (s.bp === 'desktop') return;
            var v = fv((d[s.bp] || {}).weight);
            html += '<span role="button" tabindex="0" spellcheck="false" class="bnp-own dashicons ' + s.icon + (v === '—' ? ' bnp-val-empty' : '') + '" ' + da + ' data-field="weight" data-bp="' + s.bp + '">' + escH(v) + '</span>';
        });
        html += '</span></td>';
        screens.forEach(function (b) {
            var bpData = d[b.bp] || {};
            rFields.forEach(function (f) {
                var v = fv(bpData[f]);
                html += '<td class="bnp-td-' + b.cls + (f === 'size' ? ' bnp-first' : f === 'word_spacing' ? ' bnp-last' : '') + '"><span ' + ce + ' ' + da + ' data-field="' + f + '" data-bp="' + b.bp + '"' + ec(bpData[f]) + '>' + escH(v) + '</span></td>';
            });
        });
        html += '</tr>';
        return html;
    }

    function buildColorRow(id, d) {
        d = d || {};
        var eH  = escH(id);
        var ce  = 'contenteditable="true" spellcheck="false"';
        var da  = 'data-type="color" data-id="' + eH + '"';
        var html = '<tr data-new-row="1">';
        html += '<td class="col-check"><input type="checkbox" class="bnp-row-check" data-type="color" data-id="' + eH + '"></td>';
        html += '<td class="col-name"><span ' + ce + ' ' + da + ' data-field="name" data-bp="">' + escH(d.label || 'New Color') + '</span></td>';
        html += '<td class="col-id"><span class="bnp-id">' + eH + '</span></td>';
        ['value'].concat(extraColumns).forEach(function (field) {
            var hex = (d[field] && d[field] !== '—') ? d[field] : '';
            html += '<td><div class="bnp-color-cell">' +
                '<button class="bnp-swatch-wrap" title="Pick color" type="button">' +
                '<span class="bnp-swatch-color" style="background-color:' + cssValue(hex || '#fff') + ';"></span>' +
                '</button>' +
                '<span ' + ce + ' class="bnp-hex' + (hex ? '' : ' bnp-val-empty') + '" ' + da + ' data-field="' + escH(field) + '" data-bp="">' + escH(hex || '—') + '</span>' +
                (field === 'value' ? ownIcons('color', id, field, d) : '') +
                '</div></td>';
        });
        html += '</tr>';
        return html;
    }

    document.querySelectorAll('.bnp-add-row').forEach(function (btn) {
        btn.addEventListener('click', function () {
            var type  = btn.dataset.type;
            var label = btn.querySelector('.dashicons');
            btn.disabled = true;
            if (label) label.className = 'dashicons dashicons-update bnp-spin';

            var form = new FormData();
            form.append('action', 'binaryplane_gm_add_global');
            form.append('nonce',  nonce);
            form.append('type',   type);

            fetch(ajaxUrl, { method: 'POST', body: form })
                .then(function (r) { return r.json(); })
                .then(function (res) {
                    btn.disabled = false;
                    if (label) label.className = 'dashicons dashicons-plus-alt2';
                    if (!res.success) { showToast(res.data || 'Could not add item', true); return; }

                    var newId  = res.data.id;
                    var tbody  = document.querySelector('.bnp-table tbody');
                    if (!tbody) return;

                    // Inject new row
                    var html = type === 'font' ? buildFontRow(newId, res.data) : buildColorRow(newId, res.data);
                    tbody.insertAdjacentHTML('beforeend', html);

                    var newRow  = tbody.lastElementChild;
                    var nameEl  = newRow.querySelector('[data-field="name"]');

                    initRow(newRow);
                    syncCount();

                    // Scroll + focus the name cell
                    newRow.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
                    if (nameEl) {
                        nameEl.focus();
                        // Select all so typing replaces the placeholder
                        var range = document.createRange();
                        range.selectNodeContents(nameEl);
                        var sel = window.getSelection();
                        sel.removeAllRanges();
                        sel.addRange(range);
                    }
                    // Apply current screen-opts visibility classes
                    applyScreenOpts();
                })
                .catch(function () {
                    btn.disabled = false;
                    if (label) label.className = 'dashicons dashicons-plus-alt2';
                    showToast('Could not reach the site. Try again.', true);
                });
        });
    });

    /* ──────────────────────────────────────────────────
       TOAST NOTIFICATION
    ────────────────────────────────────────────────── */

    function showToast(msg, isError) {
        var prev = document.querySelector('.bnp-toast');
        if (prev) prev.remove();
        var t = document.createElement('div');
        t.className = 'bnp-ui bnp-toast' + (isError ? ' bnp-toast--error' : '');
        t.setAttribute('role', isError ? 'alert' : 'status');
        t.textContent = msg;
        document.body.appendChild(t);
        requestAnimationFrame(function () {
            t.classList.add('is-visible');
            setTimeout(function () {
                t.classList.remove('is-visible');
                setTimeout(function () { t.remove(); }, 220);
            }, isError ? 6000 : 2400);
        });
    }

    /* ──────────────────────────────────────────────────
       QUESTIONS  (before deleting or discarding)
    ────────────────────────────────────────────────── */

    // Resolves to true for the red button, false for Cancel or Escape
    function askFirst(q) {
        return new Promise(function (resolve) {
            var dlg = document.createElement('dialog');
            dlg.className = 'bnp-ui bnp-dialog';
            dlg.setAttribute('aria-labelledby', 'bnp-dialog-title');
            dlg.innerHTML =
                '<h2 class="bnp-dialog-title" id="bnp-dialog-title"></h2>' +
                '<p class="bnp-dialog-text"></p>' +
                '<form method="dialog" class="bnp-dialog-actions">' +
                    '<button class="bnp-btn bnp-btn--secondary" value="no">Cancel</button>' +
                    '<button class="bnp-btn bnp-btn--danger" value="yes"></button>' +
                '</form>';
            // As text, never as HTML: names may come from an imported file
            dlg.querySelector('.bnp-dialog-title').textContent = q.title;
            dlg.querySelector('.bnp-dialog-text').textContent  = q.text;
            dlg.querySelector('.bnp-btn--danger').textContent  = q.yes;
            if (q.list) {
                var ul = document.createElement('ul');
                ul.className = 'bnp-dialog-list';
                q.list.forEach(function (name) {
                    var li = document.createElement('li');
                    li.textContent = name;
                    ul.appendChild(li);
                });
                dlg.insertBefore(ul, dlg.querySelector('form'));
            }
            dlg.addEventListener('close', function () {
                dlg.remove();
                resolve(dlg.returnValue === 'yes');
            });
            document.body.appendChild(dlg);
            dlg.showModal();
        });
    }

    /* ──────────────────────────────────────────────────
       HISTORY PANEL
       Saved changes of this plugin and its add-ons (see includes/history.php).
       After an undo or redo add-ons get the event binaryplane:history with { source, id, redo }.
    ────────────────────────────────────────────────── */

    var historyBtn = document.getElementById('bnp-history-btn');
    if (historyBtn) historyBtn.addEventListener('click', openHistory);

    function make(tag, cls, text) {
        var el = document.createElement(tag);
        if (cls) el.className = cls;
        if (text !== undefined) el.textContent = text; // always as text: names may come from an imported file
        return el;
    }

    function openHistory() {
        var dlg = make('dialog', 'bnp-ui bnp-history');
        dlg.setAttribute('aria-labelledby', 'bnp-history-title');
        dlg.innerHTML =
            '<div class="bnp-history-box">' +
                '<header class="bnp-history-head">' +
                    '<div><h2 class="bnp-list-title" id="bnp-history-title">History</h2>' +
                    '<p class="bnp-hint">Saved changes made on this screen. Changes made inside Elementor are not listed.</p></div>' +
                    '<button class="bnp-btn bnp-btn--icon" type="button" aria-label="Close"><span class="dashicons dashicons-no-alt"></span></button>' +
                '</header>' +
                '<p class="bnp-history-msg" role="status"></p>' +
                '<div class="bnp-history-list"><span class="bnp-dots" aria-label="Loading"><i></i><i></i><i></i></span></div>' +
            '</div>';
        var list  = dlg.querySelector('.bnp-history-list');
        var msg   = dlg.querySelector('.bnp-history-msg');
        var shown = 0;

        dlg.querySelector('.bnp-btn--icon').addEventListener('click', function () { dlg.close(); });
        dlg.addEventListener('click', function (e) { if (e.target === dlg) dlg.close(); }); // beside the panel
        dlg.addEventListener('close', function () { dlg.remove(); });
        document.body.appendChild(dlg);
        dlg.showModal();
        request('binaryplane_gm_history', {});

        function say(text, isError) {
            msg.textContent = '';
            msg.classList.toggle('is-error', !!isError);
            if (text) msg.appendChild(make('span', '', text));
        }

        function request(action, fields) {
            var form = new FormData();
            form.append('action', action);
            form.append('nonce',  nonce);
            if (shown) form.append('shown', shown);
            Object.keys(fields).forEach(function (k) { form.append(k, fields[k]); });
            dlg.querySelectorAll('.bnp-history-list button').forEach(function (b) { b.disabled = true; });

            return fetch(ajaxUrl, { method: 'POST', body: form })
                .then(function (r) { return r.json(); })
                .then(function (res) {
                    if (!res.success) { say(res.data || 'Something went wrong. Try again.', true); return null; }
                    draw(res.data);
                    return res.data;
                })
                .catch(function () { say('Could not reach the site. Try again.', true); return null; })
                .then(function (data) {
                    dlg.querySelectorAll('.bnp-history-list button').forEach(function (b) { b.disabled = false; });
                    if (!data && !shown) list.textContent = '';
                    return data;
                });
        }

        function draw(data) {
            var top = list.scrollTop, day = '';
            list.textContent = '';
            list.classList.toggle('is-first', !shown); // only the first time do the entries come in one by one
            shown = Math.max(data.entries.length, 1);
            data.entries.forEach(function (entry) {
                if (entry.day !== day) list.appendChild(make('h3', 'bnp-history-day', day = entry.day));
                list.appendChild(drawEntry(entry));
            });
            if (!data.entries.length) {
                list.appendChild(make('p', 'bnp-history-empty', 'Nothing here yet. From now on, every change you save on this screen is listed here.'));
            }
            if (data.more) {
                var more = make('button', 'bnp-btn bnp-btn--secondary bnp-history-more', 'Show more');
                more.type = 'button';
                more.addEventListener('click', function () { shown += 30; request('binaryplane_gm_history', {}); });
                list.appendChild(more);
            }
            list.scrollTop = top;
        }

        function drawEntry(entry) {
            var row  = make('article', 'bnp-history-entry' + (entry.undone ? ' is-undone' : ''));
            var text = make('div', 'bnp-history-text');
            text.appendChild(make('h4', '', entry.title));

            var meta = make('p', 'bnp-history-meta', entry.clock + ' \u00b7 ' + entry.user);
            if (entry.tag) meta.appendChild(make('span', 'bnp-history-tag', entry.tag));
            text.appendChild(meta);
            if (entry.undone) text.appendChild(make('p', 'bnp-history-meta', entry.undone));

            var details = make('ul', 'bnp-history-details');
            entry.details.forEach(function (d, i) {
                var li = make('li', i > 2 ? 'is-extra' : '');
                li.appendChild(make('span', 'bnp-history-label', d.label));
                if (d.from) {
                    li.appendChild(value(d.from));
                    li.appendChild(make('span', 'bnp-history-arrow', '\u2192')).setAttribute('aria-label', 'to');
                }
                if (d.to) li.appendChild(d.from ? value(d.to) : make('span', 'bnp-history-note', d.to));
                details.appendChild(li);
            });
            if (entry.details.length) text.appendChild(details);
            if (entry.details.length > 3) {
                var all = make('button', 'bnp-history-all', 'Show all ' + entry.details.length);
                all.type = 'button';
                all.addEventListener('click', function () {
                    var open = details.classList.toggle('is-open');
                    all.textContent = open ? 'Show less' : 'Show all ' + entry.details.length;
                });
                text.appendChild(all);
            }
            row.appendChild(text);

            if (entry.can) {
                var redo = entry.can === 'redo';
                var btn  = make('button', 'bnp-btn bnp-btn--secondary bnp-history-do');
                btn.type = 'button';
                btn.appendChild(make('span', 'dashicons dashicons-' + entry.can));
                btn.appendChild(document.createTextNode(redo ? ' Redo' : ' Undo'));
                btn.setAttribute('aria-label', (redo ? 'Redo: ' : 'Undo: ') + entry.title);
                btn.addEventListener('click', function () { step(entry, redo, btn); });
                row.appendChild(btn);
            }
            return row;
        }

        function value(text) {
            var el = make('span', 'bnp-history-value', text);
            if (/^#[0-9a-f]{3,8}$/i.test(text)) {
                var dot = make('i', 'bnp-history-dot');
                dot.style.backgroundColor = text;
                el.insertBefore(dot, el.firstChild);
            }
            return el;
        }

        function step(entry, redo, btn) {
            if (entry.source === 'globals' && Object.keys(dirty).length) {
                say('The table has unsaved changes. Save or discard them first.', true);
                return;
            }
            var ask = !entry.removes.length ? Promise.resolve(true) : askFirst({
                title: 'Remove ' + (entry.removes.length === 1 ? '\u201c' + entry.removes[0] + '\u201d' : entry.removes.length + ' items') + '?',
                text:  'Pages that use ' + (entry.removes.length === 1 ? 'it' : 'them') + ' lose that style. You can bring ' + (entry.removes.length === 1 ? 'it' : 'them') + ' back from History.',
                list:  entry.removes.length > 1 ? entry.removes : null,
                yes:   'Remove'
            });
            ask.then(function (sure) {
                if (!sure) return;
                say('');
                btn.classList.add('is-busy');
                btn.insertAdjacentHTML('beforeend', dots);
                request('binaryplane_gm_history_undo', { source: entry.source, id: entry.id, redo: redo ? '1' : '0' }).then(function (data) {
                    if (!data) { btn.classList.remove('is-busy'); btn.lastChild.remove(); return; }
                    // Say so once the table shows it too
                    Promise.resolve(entry.source === 'globals' && refreshTable()).then(function () { say(data.message); });
                    document.dispatchEvent(new CustomEvent('binaryplane:history', { detail: { source: entry.source, id: entry.id, redo: redo } }));
                });
            });
        }
    }

    // Take the rows and the numbers in the tabs from a fresh copy of this page
    var refreshes = 0;
    function refreshTable() {
        var mine = ++refreshes;
        return fetch(location.href, { credentials: 'same-origin' }).then(function (r) { return r.text(); }).then(function (html) {
            if (mine !== refreshes) return; // a newer copy is on its way
            var page = new DOMParser().parseFromString(html, 'text/html');
            var old  = document.querySelector('.bnp-globals tbody');
            var now  = page.querySelector('.bnp-globals tbody');
            if (!old !== !now) { location.reload(); return; } // the first item came or the last one went

            var counts = page.querySelectorAll('.bnp-tab .bnp-badge');
            document.querySelectorAll('.bnp-tab .bnp-badge').forEach(function (b, i) { if (counts[i]) b.textContent = counts[i].textContent; });
            syncExportCounts();
            if (!old) return;

            var was   = stored;
            var edits = Object.values(dirty); // typed while the page was loading
            old.replaceWith(document.importNode(now, true));
            stored = {}; last = {}; steps = []; redos = []; typing = null;
            document.querySelectorAll('.bnp-globals tbody tr').forEach(function (row) {
                initRow(row);
                var changed = Array.prototype.some.call(row.querySelectorAll('[data-field]'), function (el) { return was[cellKey(el)] !== stored[cellKey(el)]; });
                if (!changed) return;
                row.classList.add('bnp-row-highlight');
                setTimeout(function () { row.classList.remove('bnp-row-highlight'); }, 1600);
            });
            edits.forEach(function (c) {
                var el = valueFor(c);
                if (el) putValue(el, c.value);
            });
            applyScreenOpts();
            syncBulkBar();
        }).catch(function () { location.reload(); });
    }

    /* ──────────────────────────────────────────────────
       RIGHT-CLICK CONTEXT MENU
    ────────────────────────────────────────────────── */

    var activeCtx = null;

    function closeCtx() {
        if (activeCtx) { activeCtx.remove(); activeCtx = null; }
    }

    document.addEventListener('keydown', function (e) { if (e.key === 'Escape') closeCtx(); });
    document.addEventListener('click',   function (e) { if (activeCtx && !activeCtx.contains(e.target)) closeCtx(); });
    document.addEventListener('scroll',  closeCtx, true);

    function buildCtxMenu(items) {
        var menu = document.createElement('div');
        menu.className = 'bnp-ui bnp-ctx-menu';
        menu.setAttribute('role', 'menu');
        items.forEach(function (item) {
            if (item === 'sep') {
                var s = document.createElement('div');
                s.className = 'bnp-ctx-sep';
                menu.appendChild(s);
                return;
            }
            var el = document.createElement('div');
            el.className = 'bnp-ctx-item' + (item.danger ? ' is-danger' : '');
            el.setAttribute('role', 'menuitem');
            var icon = document.createElement('span');
            icon.className = 'dashicons ' + item.icon;
            el.appendChild(icon);
            el.appendChild(document.createTextNode(item.label));
            el.addEventListener('click', function () { closeCtx(); item.action(); });
            menu.appendChild(el);
        });
        return menu;
    }

    function positionCtx(menu, x, y) {
        menu.style.left = x + 'px';
        menu.style.top  = y + 'px';
        var w = menu.offsetWidth, h = menu.offsetHeight; // the full size, also while it is still zooming in
        if (x + w > window.innerWidth  - 8) menu.style.left = (x - w) + 'px';
        if (y + h > window.innerHeight - 8) menu.style.top  = (y - h) + 'px';
    }

    function copyToClipboard(text, label) {
        if (navigator.clipboard) {
            navigator.clipboard.writeText(text).then(function () { showToast(label); });
        } else {
            var ta = document.createElement('textarea');
            ta.value = text; ta.style.cssText = 'position:fixed;opacity:0;';
            document.body.appendChild(ta); ta.select();
            document.execCommand('copy'); ta.remove();
            showToast(label);
        }
    }

    function copyRowAsJson(row, type, id, name) {
        var data = { id: id, type: type, label: name };
        if (type === 'font') {
            var f = function (field, bp) {
                var sel = bp
                    ? row.querySelector('[data-field="' + field + '"][data-bp="' + bp + '"]')
                    : row.querySelector('[data-field="' + field + '"][data-bp=""]');
                if (!sel) return '';
                var v = sel.dataset.value !== undefined ? sel.dataset.value : sel.textContent.trim();
                return v === '\u2014' ? '' : v;
            };
            data.family = f('family'); data.style = f('style');
            data.transform = f('transform'); data.decoration = f('decoration');
            screens.forEach(function (s) {
                var bp = s.bp;
                data[bp] = {};
                ['size', 'weight', 'line_height', 'letter_spacing', 'word_spacing'].forEach(function (k) {
                    data[bp][k] = f(k, bp);
                });
            });
        } else {
            var hexEl = row.querySelector('[data-field="value"]');
            data.value = hexEl ? hexEl.textContent.trim() : '';
        }
        Object.keys(extras[type]).forEach(function (f) { data[f] = cellValue(row.querySelector('[data-field="' + f + '"]')); });
        copyToClipboard(JSON.stringify(data, null, 2), 'Copied as JSON');
    }

    function deleteSingleRow(name, row) {
        askFirst({ title: 'Delete \u201c' + name + '\u201d?', text: 'Pages that use it lose that style. You can bring it back from History.', yes: 'Delete' }).then(function (sure) {
            if (sure) deleteRows([row.querySelector('.bnp-row-check')]);
        });
    }

    function duplicateRow(sourceRow, type, id) {
        var form = new FormData();
        form.append('action', 'binaryplane_gm_duplicate_global');
        form.append('nonce',  nonce);
        form.append('type',   type);
        form.append('id',     id);
        fetch(ajaxUrl, { method: 'POST', body: form })
            .then(function (r) { return r.json(); })
            .then(function (res) {
                if (!res.success) { showToast(res.data || 'Could not duplicate', true); return; }
                var d   = res.data;
                var html = type === 'font' ? buildFontRow(d.id, d) : buildColorRow(d.id, d);
                sourceRow.insertAdjacentHTML('afterend', html);
                var newRow = sourceRow.nextElementSibling;
                initRow(newRow);
                syncCount();
                var nameEl = newRow.querySelector('[data-field="name"]');
                newRow.classList.add('bnp-row-highlight');
                setTimeout(function () { newRow.classList.remove('bnp-row-highlight'); }, 1200);
                if (nameEl) { newRow.scrollIntoView({ behavior: 'smooth', block: 'nearest' }); nameEl.focus(); }
                applyScreenOpts();
            })
            .catch(function () { showToast('Could not reach the site. Try again.', true); });
    }

    document.addEventListener('contextmenu', function (e) {
        var row = e.target.closest('.bnp-table tbody tr');
        if (!row) return;
        e.preventDefault();
        closeCtx();

        var checkEl = row.querySelector('.bnp-row-check');
        if (!checkEl) return;
        var type = checkEl.dataset.type;
        var id   = checkEl.dataset.id;
        var nameEl = row.querySelector('[data-field="name"]');
        var name   = nameEl ? nameEl.textContent.trim() : id;

        var builtin = checkEl.disabled; // Elementor's own styles cannot be deleted

        var opens = row.querySelector('.bnp-preview, .bnp-swatch-wrap');

        var items = [
            opens && {
                icon: 'dashicons-edit',
                label: 'Open',
                action: function () { setTimeout(function () { opens.click(); }); } // after this click, which would close the color picker
            },
            {
                icon: 'dashicons-admin-page',
                label: 'Duplicate',
                action: function () { duplicateRow(row, type, id); }
            },
            'sep',
            !builtin && {
                icon: checkEl.checked ? 'dashicons-minus' : 'dashicons-yes',
                label: checkEl.checked ? 'Deselect row' : 'Select row',
                action: function () {
                    checkEl.checked = !checkEl.checked;
                    row.classList.toggle('is-selected', checkEl.checked);
                    syncBulkBar();
                }
            },
            !builtin && 'sep',
            {
                icon: 'dashicons-clipboard',
                label: 'Copy ID',
                action: function () { copyToClipboard(id, 'ID copied'); }
            }
        ].filter(Boolean);

        if (type === 'font') {
            var famEl  = row.querySelector('[data-field="family"]');
            var family = famEl ? famEl.textContent.trim() : '';
            if (family && family !== '—') {
                items.push({
                    icon: 'dashicons-editor-textcolor',
                    label: 'Copy font family',
                    action: function () { copyToClipboard(family, 'Family name copied'); }
                });
            }
        }

        if (type === 'color') {
            var hexEl2 = row.querySelector('[data-field="value"]');
            var hex2   = hexEl2 ? hexEl2.textContent.trim() : '';
            if (hex2 && hex2 !== '—') {
                items.push({
                    icon: 'dashicons-color-picker',
                    label: 'Copy hex value',
                    action: function () { copyToClipboard(hex2, 'Hex value copied'); }
                });
            }
        }

        items.push({
            icon: 'dashicons-media-code',
            label: 'Copy as JSON',
            action: function () { copyRowAsJson(row, type, id, name); }
        });

        if (!builtin) {
            items.push('sep');
            items.push({
                icon: 'dashicons-trash',
                label: 'Delete',
                danger: true,
                action: function () { deleteSingleRow(name, row); }
            });
        }

        // Inject items registered by addons (typography finder, color finder, etc.)
        if (window.bnpCtxExtensions.length) {
            items.push('sep');
            window.bnpCtxExtensions.forEach(function(ext) {
                if (!ext.types || ext.types.indexOf(type) !== -1) {
                    items.push({
                        icon: ext.icon,
                        label: ext.label,
                        action: (function(e) { return function() { e.action(row, type, id, name); }; })(ext)
                    });
                }
            });
        }

        var menu = buildCtxMenu(items);
        document.body.appendChild(menu);
        positionCtx(menu, e.clientX, e.clientY);
        activeCtx = menu;
    });

    /* ──────────────────────────────────────────────────
       WHICH SCREEN SIZES TO SHOW  (typography tab only)
    ────────────────────────────────────────────────── */

    var SO_KEY  = 'bnp_screen_opts';
    var soState = { weight: false };
    var soKeys  = ['weight'];
    var soStyle = document.head.appendChild(document.createElement('style'));
    screens.forEach(function (s) { soState[s.cls] = !s.extra; soKeys.push(s.cls); });

    // Restore persisted state
    try {
        var saved = localStorage.getItem(SO_KEY);
        if (saved) soState = Object.assign(soState, JSON.parse(saved));
    } catch (e) {}

    // The weights of a font share one cell, or have a column under each screen.
    // The values themselves move, so edits, undo and saving work the same in both.
    function placeWeights(row) {
        var home = row.weightCell || (row.weightCell = row.querySelector('.col-weight'));
        if (!home || !soState || soState.weight === !home.parentNode) return; // no soState yet: applyScreenOpts() does all rows
        var bad   = row.querySelector('.is-invalid > [data-field="weight"]');
        var cells = [];
        if (!soState.weight) row.insertBefore(home, row.querySelector('.bnp-first'));
        screens.forEach(function (s) {
            var el   = (home.parentNode && !soState.weight ? row : home).querySelector('[data-field="weight"][data-bp="' + s.bp + '"]');
            var from = el.closest('td'), to = home;
            if (soState.weight) {
                to = document.createElement('td');
                to.className = 'bnp-td-' + s.cls;
                row.querySelector('[data-field="size"][data-bp="' + s.bp + '"]').closest('td').after(to);
            }
            if (to !== home) to.appendChild(el);
            else if (s.bp === 'desktop') home.prepend(el);
            else home.querySelector('.bnp-owns').appendChild(el);
            if (from !== home) from.remove();
            if (s.bp !== 'desktop') {
                el.classList.toggle('bnp-own', !soState.weight);
                ('dashicons ' + s.icon).split(' ').forEach(function (c) { el.classList.toggle(c, !soState.weight); });
                if (soState.weight) {
                    ['role', 'tabindex', 'title', 'aria-label'].forEach(function (a) { el.removeAttribute(a); });
                    el.setAttribute('contenteditable', 'true');
                } else {
                    el.removeAttribute('contenteditable');
                    el.setAttribute('role', 'button');
                    el.tabIndex = 0;
                    nameOwn(el);
                }
            }
            cells.push([to, !!dirty[cellKey(el)]]);
        });
        if (soState.weight) home.remove();
        home.classList.remove('is-dirty', 'is-invalid');
        cells.forEach(function (c) { if (c[1]) c[0].classList.add('is-dirty'); if (c[1] && bad) c[0].classList.add('is-invalid'); });
    }

    function placeWeightHeads() {
        var first = document.querySelector('.bnp-globals thead .bnp-first');
        if (!first) return;
        var table = first.closest('table');
        var home  = table.weightHead || (table.weightHead = table.querySelector('.bnp-th-weight'));
        if (soState.weight === !home.parentNode) return;
        if (soState.weight) home.remove(); else first.before(home);
        screens.forEach(function (s) {
            var heads = table.querySelectorAll('.bnp-th-' + s.cls); // the screen, then its columns
            heads[0].colSpan = soState.weight ? 5 : 4;
            if (!soState.weight) { heads[2].remove(); return; }
            var th = document.createElement('th');
            th.className   = 'bnp-th bnp-th-' + s.cls;
            th.textContent = 'Weight';
            heads[1].after(th);
        });
    }

    function applyScreenOpts() {
        var wrap = document.querySelector('.bnp-wrap');
        if (!wrap) return;
        // Hidden screens, and every other visible one a little darker
        var shown = screens.filter(function (s) { return soState[s.cls]; });
        soStyle.textContent = screens.map(function (s) {
            var cells = '.bnp-globals .bnp-t', at = shown.indexOf(s);
            if (at < 0) return cells + 'd-' + s.cls + ',' + cells + 'h-' + s.cls + '{display:none}';
            return '.bnp-list:has(.bnp-so-check:hover #bnp-so-' + s.cls + '){--over-' + s.cls + ':rgba(20,20,20,.06)}'
                + cells + 'd-' + s.cls + '{--band:' + (at % 2 ? 'var(--surface)' : 'var(--surface-2)') + ';--lit:var(--over-' + s.cls + ')}'
                + cells + 'h-' + s.cls + '{--band:' + (at % 2 ? 'var(--surface-2)' : 'var(--track)') + '}';
        }).join('');
        var showBtn = document.getElementById('bnp-show-btn');
        var hidden  = screens.filter(function (s) { return !soState[s.cls]; }).map(function (s) { return s.label.toLowerCase(); });
        if (showBtn) {
            showBtn.classList.toggle('has-hidden', !!hidden.length);
            showBtn.title = hidden.length ? 'Hidden: ' + hidden.join(', ') : '';
        }
        placeWeightHeads();
        document.querySelectorAll('.bnp-font-row').forEach(placeWeights);
        // Keep checkboxes in sync (needed on first load)
        soKeys.forEach(function (bp) {
            var cb = document.getElementById('bnp-so-' + bp);
            if (cb) cb.checked = soState[bp];
        });
    }

    // Apply immediately so columns are hidden before the user sees them
    applyScreenOpts();

    soKeys.forEach(function (bp) {
        var cb = document.getElementById('bnp-so-' + bp);
        if (!cb) return;
        cb.addEventListener('change', function () {
            soState[bp] = cb.checked;
            try { localStorage.setItem(SO_KEY, JSON.stringify(soState)); } catch (e) {}
            applyScreenOpts();
        });
    });

    /* ──────────────────────────────────────────────────
       FONT PREVIEW MODAL
    ────────────────────────────────────────────────── */

    var fontModal         = document.getElementById('bnp-font-modal');
    var fontModalClose    = document.getElementById('bnp-font-modal-close');
    var fontModalCancel   = document.getElementById('bnp-font-modal-cancel');
    var fontModalApply    = document.getElementById('bnp-font-modal-apply');
    var fmpPreview        = document.getElementById('bnp-fmp-preview');
    var fmpFamilyInput    = document.getElementById('bnp-fmp-family');
    var fmpFamilyList     = document.getElementById('bnp-fmp-family-list');
    var fontModalTitle    = document.getElementById('bnp-font-modal-title');

    // Working state for the currently open modal
    var fmpState     = {};
    var fmpSavedState = null; // snapshot of values at open time (never mutated while modal is open)
    var fmpSourceRow = null;
    var fmpActiveBp  = 'desktop'; // tracks which BP tab is visible

    // Flat list of all font names for the family search
    var allFontsFlat = [];
    ['custom', 'system', 'google'].forEach(function (k) {
        ((bnpData.fonts || {})[k] || []).forEach(function (f) { allFontsFlat.push(f); });
    });

    // Label maps for flat fields
    var fmpFlatLabels = {
        style:      { '': '—', 'normal': 'Normal', 'italic': 'Italic', 'oblique': 'Oblique' },
        transform:  { '': '—', 'none': 'None', 'capitalize': 'Capitalize', 'uppercase': 'Uppercase', 'lowercase': 'Lowercase' },
        decoration: { '': '—', 'none': 'None', 'underline': 'Underline', 'overline': 'Overline', 'line-through': 'Line-through' }
    };

    // Append 'px' to a plain number; pass through any value that already has a unit,
    // is a CSS function (clamp, calc, etc.), or is empty.
    function fmpPx(v) {
        if (!v || v === '—') return '';
        v = v.trim();
        return /^-?[\d.]+$/.test(v) ? v + 'px' : v;
    }

    // Parse a stored CSS value (e.g. "16px", "1.5em", "clamp(...)") into
    // {val, unit} for populating the modal inputs.
    // defaultUnit is the field's first unit option (e.g. 'px', '' for line-height).
    function fmpParseValUnit(v, defaultUnit) {
        defaultUnit = defaultUnit !== undefined ? defaultUnit : 'px';
        if (!v || v === '—') return { val: '', unit: defaultUnit };
        v = v.trim();
        var m = v.match(/^(-?[\d.]+)\s*(px|em|rem|%|vw|vh|ch|ex|pt|cm|mm)$/i);
        if (m) return { val: m[1], unit: m[2].toLowerCase() };
        if (/^-?[\d.]+$/.test(v)) return { val: v, unit: defaultUnit };
        return { val: v, unit: 'custom' };
    }

    // Combine numeric value + unit into a CSS string stored in fmpState.
    // unit='' means unitless (used for line-height); unit='custom' means val is a raw CSS expression.
    function fmpCombineValUnit(val, unit) {
        val = (val || '').trim();
        if (!val) return '';
        if (unit === 'custom' || unit === '') return val;
        return val + unit;
    }

    // Offers units the list does not have (vh, %, ch…) when a value uses one
    function fmpSetUnit(unitSel, unit) {
        if (!Array.from(unitSel.options).some(function (o) { return o.value === unit; })) {
            unitSel.add(new Option(unit, unit), unitSel.options.length - 1);
        }
        unitSel.value = unit;
    }

    // Mark an input as numeric-only (when unit != 'custom') or free-text ('custom').
    // Call whenever a unit select changes or an input is first populated.
    function fmpSetInputNumericMode(inp, unit) {
        if (!inp) return;
        if (unit === 'custom') {
            delete inp.dataset.numericOnly;
            inp.placeholder = 'CSS value';
        } else {
            inp.dataset.numericOnly = '1';
            inp.placeholder = '—';
        }
    }

    // Render the saved-state reference panel inside the modal.
    function fmpRenderSavedPanel() {
        var content = document.getElementById('bnp-fmp-saved-content');
        if (!content || !fmpSavedState) return;

        var fieldLabels = { size: 'Size', weight: 'Weight', line_height: 'Line height', letter_spacing: 'Letter spacing', word_spacing: 'Word spacing' };

        function savedRow(key, val) {
            return '<div class="bnp-fmp-saved-row">' +
                '<span class="bnp-fmp-saved-key">' + escH(key) + '</span>' +
                '<span class="bnp-fmp-saved-val">' + escH(val || '—') + '</span>' +
                '</div>';
        }

        var html = '<div class="bnp-fmp-saved-flat">';
        html += savedRow('Family',     fmpSavedState.family     || '—');
        html += savedRow('Style',      fmpFlatLabels.style[fmpSavedState.style]           || fmpSavedState.style      || '—');
        html += savedRow('Transform',  fmpFlatLabels.transform[fmpSavedState.transform]   || fmpSavedState.transform  || '—');
        html += savedRow('Decoration', fmpFlatLabels.decoration[fmpSavedState.decoration] || fmpSavedState.decoration || '—');
        html += '</div>';

        html += '<div class="bnp-fmp-saved-bps">';
        screens.forEach(function (b) {
            var bpData = fmpSavedState.bp[b.bp] || {};
            html += '<div class="bnp-fmp-saved-bp bnp-fmp-saved-bp--' + b.cls + '">';
            html += '<div class="bnp-fmp-saved-bp-head">' +
                '<span class="dashicons ' + b.icon + '"></span>' + escH(b.label) + '</div>';
            ['size', 'weight', 'line_height', 'letter_spacing', 'word_spacing'].forEach(function (f) {
                html += savedRow(fieldLabels[f], bpData[f] || '—');
            });
            ['family', 'style', 'transform', 'decoration'].forEach(function (f) {
                var name = extraOn('font', f, b.bp), v = name && fmpSavedState.extra[name];
                if (v) html += savedRow(f.charAt(0).toUpperCase() + f.slice(1), (fmpFlatLabels[f] || {})[v] || v);
            });
            html += '</div>';
        });
        html += '</div>';

        content.innerHTML = html;
    }

    // The value a screen shows: its own, else that of the next bigger screen, down from desktop.
    // Widescreen, the only one above desktop, takes it from desktop.
    function fmpOwn(bp, field) { // set for this screen itself
        if (!(field in fmpState)) return fmpState.bp[bp][field];
        return bp === 'desktop' ? fmpState[field] : fmpState.extra[extraOn('font', field, bp)] || ''; // family, style, transform, decoration
    }
    function fmpSource(bp, field) { // the screen it comes from
        var i = screens.map(function (s) { return s.bp; }).indexOf(bp);
        while (!fmpOwn(screens[i].bp, field) && screens[i].bp !== 'desktop') i += screens[i].bp === 'widescreen' ? 1 : -1;
        return screens[i];
    }
    function fmpValueOn(bp, field) { return fmpOwn(fmpSource(bp, field).bp, field); }

    // The icon of the screen that an empty field takes its value from, beside the label. No source: no icon
    function markSource(label, source) {
        var icon = label.querySelector('.bnp-from');
        if (!source) { if (icon) icon.remove(); return; }
        var look = 'bnp-from dashicons ' + source.icon;
        if (icon && icon.className === look) return;
        if (!icon) {
            icon = make('span');
            icon.setAttribute('role', 'img');
            label.appendChild(icon);
        }
        icon.className = look;
        icon.title     = 'Not set for this screen. It uses the value from ' + source.label + '.';
        icon.setAttribute('aria-label', icon.title);
    }

    // Empty fields show in grey what the screen uses, and their slider stands there
    function fmpShowInherited() {
        fontModal.querySelectorAll('.bnp-fmp-bp-panel[data-bp="' + fmpActiveBp + '"] .bnp-fmp-bp-input').forEach(function (inp) {
            var source  = fmpSource(fmpActiveBp, inp.dataset.field);
            var from    = source.bp === fmpActiveBp ? '' : fmpState.bp[source.bp][inp.dataset.field];
            var row     = inp.closest('.bnp-fmp-row');
            var label   = row.querySelector('.bnp-fmp-row-label');
            markSource(label, from ? source : null);
            var unitSel = row.querySelector('.bnp-fmp-unit');
            var slider  = row.querySelector('.bnp-fmp-slider');
            // The unit goes along, but not while someone types here or after they chose another one
            if (!from) delete inp.dataset.from;
            else if (unitSel && inp.dataset.from !== from && document.activeElement !== inp) {
                inp.dataset.from = from;
                fmpSetUnit(unitSel, fmpParseValUnit(from, unitSel.dataset.defaultUnit).unit);
                fmpSetInputNumericMode(inp, unitSel.value);
                if (slider) slider.disabled = unitSel.value !== 'px';
            }
            var number  = unitSel && /^-?[\d.]+/.test(from) && from.replace(/^-?[\d.]+/, '') === unitSel.value ? parseFloat(from) : null;
            inp.placeholder = !from ? (unitSel && unitSel.value === 'custom' ? 'CSS value' : '—') : number === null ? from : number;
            if (!slider) return;
            slider.classList.toggle('is-inherited', !fmpState.bp[fmpActiveBp][inp.dataset.field]);
            if (number === null || slider.disabled) return;
            slider.value = number;
            fmpFillSlider(slider);
        });
    }

    function fmpApplyToPreview() {
        if (!fmpPreview) return;
        var on     = function (field) { return fmpValueOn(fmpActiveBp, field); };
        var fam    = on('family');
        if (googleFontSet[fam]) loadGoogleFont(fam);
        fmpPreview.style.fontFamily     = (fam && fam !== '—') ? '"' + fam + '", sans-serif' : 'inherit';
        fmpPreview.style.fontStyle      = on('style')      || '';
        fmpPreview.style.textTransform  = on('transform')  || '';
        fmpPreview.style.textDecoration = on('decoration') || '';
        fmpPreview.style.fontWeight     = on('weight');
        // Per-BP properties — fmpPx handles px-only numbers, passes everything else through
        fmpPreview.style.fontSize      = fmpPx(on('size')) || '48px';
        fmpPreview.style.lineHeight    = on('line_height') || '';
        fmpPreview.style.letterSpacing = fmpPx(on('letter_spacing'));
        fmpPreview.style.wordSpacing   = fmpPx(on('word_spacing'));
        fmpShowInherited();
        drawTicker();
        // On every change, also of the screen: add-ons draw their own fields here
        document.dispatchEvent(new CustomEvent('binaryplane-gm:font-window', { detail: {
            box: fontModal, screen: fmpActiveBp, own: fmpOwn, source: fmpSource, markSource: markSource, placeThumb: placeThumb, familyField: fmpFamilyField,
            set: function (bp, field, value) { fmpState.extra[extraOn('font', field, bp)] = value; fmpApplyToPreview(); }
        } }));
    }

    // ── Weight ticker: a dot for each weight the font has. In this window, and under a weight cell in the table ──
    var weightNames = { 100: 'Thin', 200: 'Extra light', 300: 'Light', 400: 'Regular', 500: 'Medium', 600: 'Semibold', 700: 'Bold', 800: 'Extra bold', 900: 'Black' };

    // weight is what the screen shows, own whether it is set for this screen itself
    function paintTicker(ticker, family, weight, own) {
        var list = weightsOf(family);
        if (ticker.dataset.weights !== list.join()) {
            ticker.dataset.weights = list.join();
            ticker.innerHTML = list.map(function (w) { return '<span class="bnp-tick" data-weight="' + w + '"><i></i></span>'; }).join('')
                + '<span class="bnp-ticker-grip"></span><span class="bnp-ticker-tip" aria-hidden="true"><b></b><span></span></span>';
        }
        var want = parseFloat(String(weight || 400).replace('normal', '400').replace('bold', '700')) || 400;
        var now  = nearestWeight(want, list);
        ticker.querySelectorAll('.bnp-tick').forEach(function (t) {
            t.classList.toggle('is-current', +t.dataset.weight === now);
            t.classList.toggle('is-below', +t.dataset.weight < now);
        });
        ticker.style.setProperty('--at', (list.indexOf(now) + .5) / list.length * 100 + '%');
        ticker.classList.toggle('is-inherited', !own);
        ticker.setAttribute('aria-valuemin', list[0]);
        ticker.setAttribute('aria-valuemax', list[list.length - 1]);
        ticker.setAttribute('aria-valuenow', now);
        ticker.setAttribute('aria-valuetext', now + ' ' + weightNames[now]);
        ticker.nextElementSibling.textContent = want !== now ? 'This font has no ' + want + ', so browsers use ' + now + '.'
            : list.length === 1 ? 'This font only comes in ' + now + '.' : '';
    }

    function drawTicker() {
        paintCellTicker();
        if (!fontModal || !fmpState.bp) return;
        var ticker = fontModal.querySelector('.bnp-ticker[data-bp="' + fmpActiveBp + '"]');
        if (ticker) paintTicker(ticker, fmpValueOn(fmpActiveBp, 'family'), fmpValueOn(fmpActiveBp, 'weight'), fmpState.bp[fmpActiveBp].weight);
    }

    function tickTip(ticker, weight) {
        ticker.classList.toggle('has-tip', !!weight);
        if (!weight) return;
        var tick = ticker.querySelector('[data-weight="' + weight + '"]');
        var tip  = ticker.querySelector('.bnp-ticker-tip');
        var name = tip.lastElementChild;
        tip.style.left = tick.offsetLeft + tick.offsetWidth / 2 + 'px';
        if (tip.firstElementChild.textContent === String(weight)) return;
        tip.firstElementChild.textContent = weight;
        name.textContent = weightNames[weight];
        if (!ticker.classList.contains('is-held')) name.replaceWith(name.cloneNode(true)); // plays its small arrival again
    }

    // The weight that lies `by` dots further
    function nextWeight(ticker, by) {
        var list = ticker.dataset.weights.split(',');
        return list[Math.max(0, Math.min(list.length - 1, list.indexOf(ticker.getAttribute('aria-valuenow')) + by))];
    }

    function useTicker(ticker, pick) {
        var held = null; // { x: where the pointer went down, off: from the pointer to the middle of the handle }
        function tickTo(weight) { tickTip(ticker, weight); pick(String(weight)); }
        function at(x) { // where on the line, counted in dots, and the weight of the nearest dot
            var r = ticker.getBoundingClientRect(), list = ticker.dataset.weights.split(',');
            var dot = Math.max(0, Math.min(list.length - 1, (x - r.left) / r.width * list.length - .5));
            return { weight: list[Math.round(dot)], left: (dot + .5) / list.length * 100 + '%' };
        }
        // While held, the handle and its label stand exactly under the pointer. Only letting go moves them to the dot
        function follow(e) {
            var to = at(e.clientX + held.off);
            tickTo(to.weight);
            ticker.style.setProperty('--hand', to.left);
            ticker.querySelector('.bnp-ticker-tip').style.left = to.left;
        }
        function release() {
            held = null;
            ticker.classList.remove('is-held', 'is-scrubbing');
            ticker.style.removeProperty('--hand');
        }
        ticker.addEventListener('pointerdown', function (e) {
            if (e.button) return;
            var grip = ticker.querySelector('.bnp-ticker-grip').getBoundingClientRect(), off = grip.left + grip.width / 2 - e.clientX;
            held = { x: e.clientX, off: Math.abs(off) <= 10 ? off : 0 };
            ticker.setPointerCapture(e.pointerId);
            ticker.classList.add('is-held');
            follow(e);
        });
        ticker.addEventListener('pointermove', function (e) {
            if (!held) { if (e.pointerType !== 'touch') tickTip(ticker, at(e.clientX).weight); return; }
            if (Math.abs(e.clientX - held.x) > 2) ticker.classList.add('is-scrubbing');
            if (ticker.classList.contains('is-scrubbing')) follow(e);
        });
        ticker.addEventListener('pointerup', function (e) {
            if (!held) return;
            release();
            tickTip(ticker, e.pointerType === 'touch' ? null : ticker.getAttribute('aria-valuenow'));
        });
        ticker.addEventListener('pointercancel', function () { release(); tickTip(ticker); });
        ticker.addEventListener('pointerleave', function () { if (!held) tickTip(ticker); });
        ticker.addEventListener('blur', function () { tickTip(ticker); });
        ticker.addEventListener('keydown', function (e) {
            var by = { ArrowLeft: -1, ArrowDown: -1, ArrowRight: 1, ArrowUp: 1, Home: -9, End: 9 }[e.key];
            if (!by) return;
            e.preventDefault();
            tickTo(nextWeight(ticker, by));
        });
    }

    // Goes through the text field, so typing and ticking are the same edit
    if (fontModal) fontModal.querySelectorAll('.bnp-ticker').forEach(function (ticker) {
        useTicker(ticker, function (weight) {
            var inp = ticker.closest('.bnp-fmp-row').querySelector('.bnp-fmp-bp-input');
            if (inp.value === weight) return;
            inp.value = weight;
            inp.dispatchEvent(new Event('input', { bubbles: true }));
        });
    });

    // ── The same ticker under the weight cell that is being edited ──
    var cellTicker = null; // { el: the cell's value, box, ticker }

    function paintCellTicker() {
        if (!cellTicker) return;
        var row = cellTicker.el.closest('tr'), own = '', shown = '', past = false;
        screens.forEach(function (s) { // biggest first; every screen but widescreen passes its weight on
            var v = row.querySelector('[data-field="weight"][data-bp="' + s.bp + '"]').textContent.trim().replace(/^—$/, '');
            if (s.bp === cellTicker.el.dataset.bp) { own = v; past = true; }
            else if (!past && s.bp !== 'widescreen') shown = v || shown;
            if (s.bp === 'desktop' && cellTicker.el.dataset.bp === 'widescreen') shown = v;
        });
        paintTicker(cellTicker.ticker, familyOn(row, cellTicker.el.dataset.bp), own || shown, own);
    }

    function placeCellTicker() {
        var r = cellTicker.el.closest('td').getBoundingClientRect(), w = cellTicker.box.offsetWidth;
        cellTicker.box.style.left = Math.max(8, Math.min(window.innerWidth - w - 8, r.left + r.width / 2 - w / 2)) + 'px';
        cellTicker.box.style.top  = r.bottom + 4 + 'px';
    }

    function closeCellTicker() {
        if (!cellTicker) return;
        cellTicker.box.remove();
        cellTicker = null;
    }

    document.addEventListener('focusin', function (e) {
        if (!e.target.matches('.bnp-globals [data-field="weight"][contenteditable="true"]')) return;
        closeCellTicker();
        var el  = e.target;
        var box = document.createElement('div');
        box.className = 'bnp-ui bnp-weight-pop';
        box.setAttribute('aria-hidden', 'true'); // the cell itself is the way in for screen readers
        box.innerHTML = '<div class="bnp-ticker"></div><p class="bnp-hint bnp-ticker-note"></p>';
        box.addEventListener('pointerdown', function (ev) { ev.preventDefault(); });
        box.addEventListener('mousedown', function (ev) { ev.preventDefault(); }); // the cell keeps the focus
        document.body.appendChild(box);
        cellTicker = { el: el, box: box, ticker: box.firstElementChild };
        useTicker(cellTicker.ticker, function (weight) { if (cellValue(el) !== weight) putValue(el, weight); });
        paintCellTicker();
        placeCellTicker();
    });
    document.addEventListener('focusout', function (e) { if (cellTicker && e.target === cellTicker.el) closeCellTicker(); });
    window.addEventListener('scroll', function () { if (cellTicker) placeCellTicker(); }, true);
    window.addEventListener('resize', closeCellTicker);
    document.addEventListener('keydown', function (e) {
        if (!cellTicker || e.target !== cellTicker.el) return;
        if (e.key === 'Escape') return closeCellTicker();
        if (e.key !== 'ArrowUp' && e.key !== 'ArrowDown') return;
        e.preventDefault();
        putValue(cellTicker.el, nextWeight(cellTicker.ticker, e.key === 'ArrowUp' ? 1 : -1));
    });

    // Put a pill group's thumb behind its active pill. It slides, unless "still" is set.
    function placeThumb(group, still) {
        var on = group.querySelector('.is-active');
        group.classList.toggle('bnp-thumb-none', !on);
        if (!on || !on.offsetWidth) return; // hidden: the observer below places it once it shows
        if (still) group.classList.add('bnp-thumb-still');
        group.style.setProperty('--thumb-x', on.offsetLeft + 'px');
        group.style.setProperty('--thumb-w', on.offsetWidth + 'px');
        if (still) {
            void group.offsetWidth; // apply the jump before the transition comes back
            group.classList.remove('bnp-thumb-still');
        }
    }

    // Pills get their size when the window opens, the font loads or the screen changes: no sliding then
    if (fontModal && window.ResizeObserver) {
        var thumbObs = new ResizeObserver(function (entries) {
            new Set(entries.map(function (en) { return en.target.parentElement; })).forEach(function (group) { placeThumb(group, true); });
        });
        fontModal.querySelectorAll('.bnp-fmp-pill, .bnp-fmp-bp-tab').forEach(function (pill) { thumbObs.observe(pill); });
    }

    function fmpSetActivePill(field, value) {
        if (!fontModal) return;
        var group = fontModal.querySelector('[data-fmp-field="' + field + '"]');
        if (!group) return;
        group.querySelectorAll('.bnp-fmp-pill').forEach(function (btn) {
            btn.classList.toggle('is-active', btn.dataset.value === value);
        });
        placeThumb(group);
    }

    // A search field with the list of all fonts under it
    function fmpFamilyField(input, box, get, set) {
        var fonts = fontList(box, input, get, function (name) {
            var item = make('div', 'bnp-fmp-fl-item', name);
            item.dataset.font     = name;
            item.style.fontFamily = cssFontName(name) + ', sans-serif';
            return item;
        }, function (name) {
            input.value = name;
            box.style.display = 'none';
            set(name);
        });
        function open() {
            box.style.display = 'block'; // first, so that its height is known
            fonts('');
        }
        input.addEventListener('input', function () {
            box.style.display = 'block'; // the list searches by itself
            set(input.value.trim());
        });
        // The chosen name is not a search: open with every font, and select the name so typing replaces it
        input.addEventListener('focus', function () { open(); input.select(); });
        input.addEventListener('click', function () { if (box.style.display === 'none') open(); }); // still focused after a font was picked
        // Escape closes the list first, the window only after that; the arrows open a closed list
        input.addEventListener('keydown', function (e) {
            var shown = box.style.display !== 'none';
            if (e.key === 'Escape' && shown) { e.stopPropagation(); box.style.display = 'none'; }
            if ((e.key === 'ArrowDown' || e.key === 'ArrowUp') && !shown) { e.preventDefault(); e.stopImmediatePropagation(); open(); }
        }, true);
        input.addEventListener('blur', function () {
            setTimeout(function () { if (document.activeElement !== input) box.style.display = 'none'; }, 160);
        });
    }
    if (fmpFamilyInput) fmpFamilyField(fmpFamilyInput, fmpFamilyList, function () { return fmpState.family; }, function (name) {
        fmpState.family = name;
        fmpApplyToPreview();
    });

    function openFontModal(triggerBtn, screen) {
        if (!fontModal) return;

        fmpSourceRow = triggerBtn.closest('tr');
        var row = fmpSourceRow;

        // Read current values from the row
        var famSpan   = row ? row.querySelector('[data-field="family"]') : null;
        var styleTrig = row ? row.querySelector('[data-field="style"]') : null;
        var transTrig = row ? row.querySelector('[data-field="transform"]') : null;
        var decorTrig = row ? row.querySelector('[data-field="decoration"]') : null;
        var nameEl    = row ? row.querySelector('[data-field="name"]') : null;

        fmpState = {
            family:     famSpan   ? famSpan.textContent.trim().replace(/^—$/, '')   : (triggerBtn.dataset.fontFamily    || ''),
            style:      styleTrig ? (styleTrig.dataset.value  || '') : (triggerBtn.dataset.fontStyle     || ''),
            transform:  transTrig ? (transTrig.dataset.value  || '') : (triggerBtn.dataset.fontTransform  || ''),
            decoration: decorTrig ? (decorTrig.dataset.value  || '') : (triggerBtn.dataset.fontDecoration || ''),
            extra:      {}, // of add-ons, e.g. style_tablet
            bp: {}
        };
        Object.keys(extras.font).forEach(function (f) {
            var el = row && row.querySelector('[data-field="' + f + '"]');
            fmpState.extra[f] = el ? cellValue(el) : '';
        });

        screens.forEach(function (s) {
            var bp = s.bp;
            fmpState.bp[bp] = {};
            ['size', 'weight', 'line_height', 'letter_spacing', 'word_spacing'].forEach(function (f) {
                var el = row ? row.querySelector('[data-field="' + f + '"][data-bp="' + bp + '"]') : null;
                var v  = el ? el.textContent.trim() : '';
                fmpState.bp[bp][f] = (v && v !== '—') ? v : '';
            });
        });

        // Snapshot saved state for the reference panel
        fmpSavedState = JSON.parse(JSON.stringify(fmpState));

        // Populate controls
        if (fmpFamilyInput) fmpFamilyInput.value = fmpState.family;
        if (fmpFamilyList) fmpFamilyList.style.display = 'none'; // opens when the field is clicked

        ['style', 'transform', 'decoration'].forEach(function (field) {
            fmpSetActivePill(field, fmpState[field]);
        });

        // BP panels — populate inputs, unit selects, and sliders
        fmpActiveBp = screen || 'desktop';
        fontModal.querySelectorAll('.bnp-fmp-bp-panel').forEach(function (panel) {
            var bp = panel.dataset.bp;
            panel.querySelectorAll('.bnp-fmp-bp-input').forEach(function (inp) {
                var field   = inp.dataset.field;
                var stored  = fmpState.bp[bp][field] || '';
                var row     = inp.closest('.bnp-fmp-row');
                var unitSel = row && row.querySelector('.bnp-fmp-unit');
                if (!unitSel) { // weight: a number or a word such as bold
                    inp.value = stored;
                    fmpInputToSlider(inp);
                    return;
                }
                var parsed  = fmpParseValUnit(stored, unitSel.dataset.defaultUnit);
                inp.value = parsed.val;
                delete inp.dataset.from;
                fmpSetUnit(unitSel, parsed.unit);
                fmpSetInputNumericMode(inp, parsed.unit);
                fmpInputToSlider(inp);
            });
        });

        // Start at the asked screen
        fontModal.querySelectorAll('.bnp-fmp-bp-tab').forEach(function (t) {
            t.classList.toggle('is-active', t.dataset.bp === fmpActiveBp);
        });
        fontModal.querySelectorAll('.bnp-fmp-bp-panel').forEach(function (p) {
            p.style.display = p.dataset.bp === fmpActiveBp ? '' : 'none';
        });

        // Set title
        var label = nameEl ? nameEl.textContent.trim() : (triggerBtn.dataset.fontLabel || fmpState.family || 'Font Preview');
        if (fontModalTitle) fontModalTitle.textContent = label || 'Font Preview';

        fmpApplyToPreview();

        // Render saved-state reference panel and ensure it starts collapsed
        fmpRenderSavedPanel();
        var _savedPanel  = document.getElementById('bnp-fmp-saved-panel');
        var _savedToggle = document.getElementById('bnp-fmp-saved-toggle');
        if (_savedPanel)  _savedPanel.classList.remove('is-open');
        if (_savedToggle) _savedToggle.classList.remove('is-open');

        fontModal.style.display = 'flex';
        setTimeout(function () { if (fmpPreview) fmpPreview.focus(); }, 80);
    }

    function closeFontModal() {
        if (!fontModal) return;
        fontModal.style.display = 'none';
        fmpSourceRow = null;
    }

    // ── Slider helpers ──

    // Update the filled-track CSS custom property so the left side shows the accent colour
    function fmpFillSlider(slider) {
        var min = parseFloat(slider.min);
        var max = parseFloat(slider.max);
        var val = parseFloat(slider.value);
        var pct = (max === min) ? 0 : Math.round(((val - min) / (max - min)) * 100);
        slider.style.setProperty('--fmp-pct', pct + '%');
    }

    // Sync a text input's numeric value → its sibling slider (no events fired).
    // Slider is only enabled when the unit select is 'px'.
    function fmpInputToSlider(inp) {
        var row = inp.closest('.bnp-fmp-row');
        if (!row) return;
        var sl      = row.querySelector('.bnp-fmp-slider');
        if (!sl) return;
        var unitSel = row.querySelector('.bnp-fmp-unit');
        var unit    = unitSel ? unitSel.value : 'px';
        sl.disabled = (unit !== 'px');
        if (!sl.disabled) {
            var n = parseFloat(inp.value);
            if (!isNaN(n)) {
                sl.value = Math.max(parseFloat(sl.min), Math.min(parseFloat(sl.max), n));
            }
            fmpFillSlider(sl);
        }
    }

    // Sync a slider → its sibling text input (no events fired)
    function fmpSliderToInput(sl) {
        var row = sl.closest('.bnp-fmp-row');
        if (!row) return;
        var inp = row.querySelector('.bnp-fmp-bp-input');
        if (inp) inp.value = sl.value;
        fmpFillSlider(sl);
    }

    // ── Pill buttons (style / transform / decoration) ──
    if (fontModal) {
        fontModal.addEventListener('click', function (e) {
            var pill = e.target.closest('.bnp-fmp-pill');
            if (!pill) return;
            var group = pill.closest('[data-fmp-field]');
            if (!group) return;
            var field = group.dataset.fmpField;
            fmpSetActivePill(field, pill.dataset.value);
            fmpState[field] = pill.dataset.value;
            fmpApplyToPreview();
        });
    }

    // ── BP tab switching ──
    if (fontModal) {
        fontModal.addEventListener('click', function (e) {
            var tab = e.target.closest('.bnp-fmp-bp-tab');
            if (!tab) return;
            var bp = tab.dataset.bp;
            fmpActiveBp = bp;
            fontModal.querySelectorAll('.bnp-fmp-bp-tab').forEach(function (t) {
                t.classList.toggle('is-active', t.dataset.bp === bp);
            });
            placeThumb(tab.parentElement);
            fontModal.querySelectorAll('.bnp-fmp-bp-panel').forEach(function (p) {
                p.style.display = p.dataset.bp === bp ? '' : 'none';
            });
            fmpApplyToPreview();
        });
    }

    // ── BP text inputs + sliders: unified input handler ──
    if (fontModal) {
        fontModal.addEventListener('input', function (e) {
            // Text input changed → combine with unit, sync slider, update state + preview
            var inp = e.target.closest('.bnp-fmp-bp-input');
            if (inp) {
                // Strip non-numeric characters when in numeric-only mode
                if (inp.dataset.numericOnly) {
                    var filtered = inp.value.replace(/[^\d.\-]/g, '');
                    if (filtered !== inp.value) {
                        var pos = inp.selectionStart - (inp.value.length - filtered.length);
                        inp.value = filtered;
                        try { inp.setSelectionRange(pos, pos); } catch (ex) {}
                    }
                }
                var bp      = inp.dataset.bp;
                var field   = inp.dataset.field;
                var row     = inp.closest('.bnp-fmp-row');
                var unitSel = row && row.querySelector('.bnp-fmp-unit');
                var unit    = unitSel ? unitSel.value : '';
                fmpState.bp[bp][field] = fmpCombineValUnit(inp.value, unit);
                fmpInputToSlider(inp);
                if (bp === fmpActiveBp) fmpApplyToPreview();
                return;
            }

            // Slider changed → sync sibling input, append its unit, update state + preview
            var sl = e.target.closest('.bnp-fmp-slider');
            if (sl && sl.dataset.bp) {
                var bp      = sl.dataset.bp;
                var field   = sl.dataset.field;
                var row     = sl.closest('.bnp-fmp-row');
                var unitSel = row && row.querySelector('.bnp-fmp-unit');
                var unit    = unitSel ? unitSel.value : '';
                fmpSliderToInput(sl);
                fmpState.bp[bp][field] = fmpCombineValUnit(sl.value, unit);
                if (bp === fmpActiveBp) fmpApplyToPreview();
            }
        });

        // An emptied field takes the unit of the bigger screen once it is left
        fontModal.addEventListener('focusout', function (e) {
            if (e.target.matches('.bnp-fmp-bp-input') && fmpState.bp && fontModal.style.display !== 'none') fmpShowInherited();
        });

        // A weight that was typed moves to one the font has
        fontModal.addEventListener('change', function (e) {
            if (!e.target.matches('.bnp-fmp-bp-input[data-field="weight"]') || !e.target.value) return;
            e.target.value = realWeight(e.target.value, fmpValueOn(e.target.dataset.bp, 'family'));
            e.target.dispatchEvent(new Event('input', { bubbles: true }));
        });

        // Unit select changed → re-combine state, toggle slider, update preview
        fontModal.addEventListener('change', function (e) {
            var unitSel = e.target.closest('.bnp-fmp-unit');
            if (!unitSel) return;
            var bp    = unitSel.dataset.bp;
            var field = unitSel.dataset.field;
            var unit  = unitSel.value;
            var row   = unitSel.closest('.bnp-fmp-row');
            var inp   = row && row.querySelector('.bnp-fmp-bp-input');
            var sl    = row && row.querySelector('.bnp-fmp-slider');
            var val   = inp ? inp.value.trim() : '';
            if (inp) fmpSetInputNumericMode(inp, unit);
            fmpState.bp[bp][field] = fmpCombineValUnit(val, unit);
            if (sl) {
                sl.disabled = (unit !== 'px');
                if (!sl.disabled) fmpFillSlider(sl);
            }
            if (bp === fmpActiveBp) fmpApplyToPreview();
        });
    }

    // ── Close / Cancel ──
    if (fontModalClose)  fontModalClose.addEventListener('click', closeFontModal);
    if (fontModalCancel) fontModalCancel.addEventListener('click', closeFontModal);
    if (fontModal) {
        fontModal.querySelector('.bnp-font-modal-backdrop').addEventListener('click', closeFontModal);
    }
    document.addEventListener('keydown', function (e) {
        if (e.key === 'Escape' && fontModal && fontModal.style.display !== 'none') closeFontModal();
    });

    // ── Numeric-only paste guard (strips non-numeric chars on paste into bp inputs) ──
    if (fontModal) {
        fontModal.addEventListener('paste', function (e) {
            var inp = e.target.closest('.bnp-fmp-bp-input');
            if (!inp || !inp.dataset.numericOnly) return;
            e.preventDefault();
            var text = (e.clipboardData || window.clipboardData).getData('text/plain');
            var stripped = text.replace(/[^\d.\-]/g, '');
            if (stripped) document.execCommand('insertText', false, stripped);
        });
    }

    // ── Saved settings panel toggle ──
    (function () {
        var savedToggle = document.getElementById('bnp-fmp-saved-toggle');
        var savedPanel  = document.getElementById('bnp-fmp-saved-panel');
        if (!savedToggle || !savedPanel) return;
        savedToggle.addEventListener('click', function () {
            var isOpen = savedPanel.classList.contains('is-open');
            savedPanel.classList.toggle('is-open', !isOpen);
            savedToggle.classList.toggle('is-open', !isOpen);
        });
    })();

    // ── Apply: write fmpState back to the row and mark dirty ──
    if (fontModalApply) {
        fontModalApply.addEventListener('click', function () {
            if (!fmpSourceRow) { closeFontModal(); return; }
            var row = fmpSourceRow;
            batch = []; // one step for undo

            // Only what was changed here is marked as edited
            // Family
            var famSpan = row.querySelector('[data-field="family"]');
            if (famSpan && fmpState.family !== fmpSavedState.family) {
                famSpan.textContent = fmpState.family || '—';
                markDirty(famSpan);
            }

            // Style / Transform / Decoration
            ['style', 'transform', 'decoration'].forEach(function (field) {
                var trig = row.querySelector('[data-field="' + field + '"]');
                if (!trig || fmpState[field] === fmpSavedState[field]) return;
                var val   = fmpState[field] || '';
                var label = (fmpFlatLabels[field] && fmpFlatLabels[field][val] !== undefined)
                    ? fmpFlatLabels[field][val] : (val || '—');
                trig.textContent   = label;
                trig.dataset.value = val;
                markDirty(trig);
            });

            Object.keys(extras.font).forEach(function (f) {
                var el = row.querySelector('[data-field="' + f + '"]');
                if (el && fmpState.extra[f] !== fmpSavedState.extra[f]) putValue(el, fmpState.extra[f]);
            });

            // Breakpoint fields
            screens.forEach(function (s) {
                var bp = s.bp;
                ['size', 'weight', 'line_height', 'letter_spacing', 'word_spacing'].forEach(function (f) {
                    var el = row.querySelector('[data-field="' + f + '"][data-bp="' + bp + '"]');
                    if (!el || fmpState.bp[bp][f] === fmpSavedState.bp[bp][f]) return;
                    var v = fmpState.bp[bp][f] || '';
                    el.textContent = v || '—';
                    el.classList.toggle('bnp-val-empty', !v);
                    markDirty(el);
                });
            });

            if (batch.length) steps.push(batch);
            batch = null;

            // Refresh the chip in the table
            updatePreviewCell(row);

            closeFontModal();
        });
    }

    // ── Open modal when preview chip is clicked ──
    document.addEventListener('click', function (e) {
        var btn = e.target.closest('.bnp-preview, .bnp-own');
        if (!btn) return;
        e.stopPropagation();
        var extra = btn.dataset.field && extras[btn.dataset.type][btn.dataset.field];
        if (btn.dataset.type === 'color') openColorPicker(btn.closest('td').querySelector('.bnp-swatch-wrap'), btn, btn.dataset.id);
        else openFontModal(btn, extra ? extra.bp : btn.dataset.bp);
    });

    /* ──────────────────────────────────────────────────
       PUBLIC API — for addons running on other tabs
       window.bnpOpenFontById(fontId) opens the preview
       modal for any typography row that is in the DOM.
    ────────────────────────────────────────────────── */

    window.bnpOpenFontById = function (fontId) {
        var chk = document.querySelector('.bnp-row-check[data-type="font"][data-id="' + CSS.escape(fontId) + '"]');
        var btn = chk && chk.closest('tr') ? chk.closest('tr').querySelector('.bnp-preview') : null;
        if (btn) openFontModal(btn);
    };

    // Auto-open when navigated here via ?bnp_preview_id=ID (e.g. from the Find & Replace addon)
    (function () {
        var params = new URLSearchParams(window.location.search);
        var pid    = params.get('bnp_preview_id');
        if (!pid) return;
        // Small delay lets the page finish rendering before opening the modal
        setTimeout(function () { window.bnpOpenFontById(pid); }, 300);
    })();

})();
