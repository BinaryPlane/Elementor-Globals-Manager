=== BinaryPlane Global Fonts & Colors for Elementor ===
Contributors: binaryplane
Tags: global fonts, global colors, typography, import export, design system
Requires at least: 6.5
Tested up to: 7.2
Requires PHP: 7.4
Stable tag: 3.2.0
License: GPLv2 or later
License URI: https://www.gnu.org/licenses/gpl-2.0.html

See all your Elementor global fonts and colors in one table. Compare them with your Figma file, edit them in place, and import or export them.

== Description ==

Elementor keeps global fonts and colors in Site Settings, where you open them one at a time. This plugin puts them all in one table in the WordPress admin, so you can compare every typography value with your Figma file and change it on the spot.

* See every global font with its desktop, tablet and mobile values side by side. Values that come from a bigger screen are shown in grey.
* Click a value to edit it: family, weight, style, size, line height, letter spacing and word spacing.
* Set a different font weight per screen, which Elementor itself has no setting for.
* Pick a weight on a slider that stops only at the weights the font really has.
* Use any CSS unit, negative spacing, or functions such as `clamp()`.
* Edit global colors with a picker that supports hex, RGBA and transparency.
* Try a font on your own text before you apply it.
* Add, duplicate and delete styles. Elementor's four built-in fonts and four built-in colors can be edited but not deleted.
* Export fonts, colors or both as JSON or CSV, and import them on another site.

Changes are saved to the active Elementor kit, so they show in Elementor's Site Settings and on every page that uses them. Only administrators can use the plugin.

= Why this plugin exists =

I was working on a project with a lot of globals set up in Elementor. I wanted to read the typography values quickly, match them with the ones in Figma and make changes.

In Elementor, that meant clicking the pencil icon for each style and relying on my memory to note the values and compare them. It became tedious to track. This plugin shows them all in one table instead.

= What it does not do =

* It edits global fonts and colors only. Elementor 4 variables and global classes are left untouched.
* It does not switch on Elementor's extra breakpoints (widescreen, laptop, tablet and mobile landscape). Those you use in Elementor can be shown in the table with the Screens menu. Values for the others are kept, exported and imported.

A Pro add-on is in the works.

This plugin is made by BinaryPlane. It is not affiliated with or endorsed by Elementor.

== Installation ==

1. Install and activate Elementor.
2. Install and activate this plugin.
3. Open **Elementor Globals** near the bottom of the admin menu.

== Frequently Asked Questions ==

= Can I undo an import? =

Yes. Open **History** and press Undo next to the import. The last 200 saved changes are kept there: edits, imports, and styles you added, copied or deleted. Before a big import it is still wise to export everything and keep the file.

= How does a different weight for tablet or mobile work? =

Elementor has one weight for all screens. The plugin stores the others next to it and adds them to the CSS that Elementor makes, so everything that uses the global font follows. Click Aa in a row to set them, or turn on "Weight per screen" in the Screens menu to edit them in the table. Leave a weight empty to use the one of the bigger screen. If you deactivate the plugin, all screens go back to the one weight.

= What happens to values that are not in my file? =

A blank cell clears that value. A column or style that is not in the file is left as it is.

= Can I edit the CSV in Excel? =

Yes. Leave the ID column as it is: the plugin uses it to match each style. Excel can turn an ID such as `12e4567` into a number, so format that column as text, or use JSON.

= Does it work with Elementor Pro? =

It uses the same global fonts and colors, so it should, and it lists Elementor Pro custom fonts in the font picker. It has been tested with the free version of Elementor only.

== External services ==

This plugin loads font previews from Google Fonts, a service provided by Google.

When an administrator opens the plugin's page, the browser requests the Google Fonts used in your global styles from `fonts.googleapis.com` and `fonts.gstatic.com`. It also requests the fonts shown while browsing the font list. Each request sends the font name, plus what a browser always sends, such as the IP address. Nothing is requested for visitors of your site by this plugin.

To stop these requests, turn off Google Fonts in Elementor's settings. The plugin follows that setting.

Google Fonts: [terms of service](https://developers.google.com/fonts/terms), [privacy and data collection](https://developers.google.com/fonts/faq/privacy).

== Credits ==

The plugin's own screen uses the DM Sans typeface by The DM Sans Project Authors, under the SIL Open Font License 1.1. It is bundled in `admin/fonts` with its license, so it is not loaded from Google.

== Screenshots ==

1. All global fonts in one table, with desktop, tablet and mobile values.
2. Try a font on your own text and adjust it before you apply it.
3. Global colors with the color picker open.
4. An import file, checked before you confirm it.

== Changelog ==

= 3.2.0 =
* New design.
* New: a font weight of its own per screen, and a slider with the weights each font really has.
* Empty values show what comes from the bigger screen, in the table and in the font window.
* Elementor's extra breakpoints can be shown, if they are switched on in Elementor.
* New History panel: see what was changed, when and by whom, and undo or redo it, also after saving.
* Ctrl+Z and Ctrl+Y work in the table. A value that is back to what is saved is no longer marked as changed.
* Font and color names stay in view while you scroll sideways.
* A Screens menu above the table picks which screens you see.
* One Export button for fonts, colors or both, as JSON or CSV.
* Dropdowns and font search work with the arrow keys, Enter and Escape.
* Questions and errors appear in the page instead of in browser pop-ups.
* Colors with transparency show it in the table.

= 3.1.0 =
* First release on WordPress.org.
* Fixed: a line height without a unit, such as 1.5, was saved as 1.5px.
* Fixed: clamp(), calc() and less common units were saved as invalid CSS.
* Fixed: when two styles had the same name, only one was shown and exported.
* Fixed: imported fonts that did not exist yet had no effect on the site.
* Fixed: importing an export did not clear values that were empty in the file.
* Fixed: saving replaced an unsaved draft in Elementor's Site Settings.
* Fixed: deleting several styles at once could leave some behind.
* Fixed: new sites showed "No active kit" until Site Settings had been saved once.
* Fixed: errors when Elementor is not active, and with damaged or edited import files.
* Changed: Elementor's built-in styles can no longer be deleted.
* Changed: values that are not valid CSS are refused and highlighted.
* Security: colors from an import file are checked before they are stored or shown.
* Security: exports need a valid link, and text that a spreadsheet would run as a formula is neutralized in CSV files.
