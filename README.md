# BinaryPlane Global Fonts & Colors for Elementor

See every Elementor global font and color in one table, so you can compare the values with your Figma file and change them in place. Font sizes and spacing for desktop, tablet and mobile sit side by side. You can also export the globals as JSON or CSV and import them on another site.

## Why this plugin exists

I was working on a project with a lot of globals set up in Elementor. I wanted to read the typography values quickly, match them with the ones in Figma and make changes.

In Elementor, that meant clicking the pencil icon for each style and relying on my memory to note the values and compare them. It became tedious to track. This plugin shows them all in one table instead.

## Requirements

- WordPress 6.5 or newer, PHP 7.4 or newer
- Elementor (tested with 3.21.8 and 4.4.4)

## Features

- Adds an admin page under **Elementor Globals**
- Typography and Colors tabs with live record counts
- Inline editing of font labels, family, weight, style, transform, decoration, and responsive values
- Responsive typography support for desktop, tablet, and mobile breakpoints
- Color editing with a popover picker supporting hex, RGBA, and alpha values
- Export current tab or all settings as **JSON** or **CSV**
- Import plugin-exported **JSON** or **CSV** files back into Elementor globals
- Supports grouped font listings for `custom`, `system`, and `google` fonts
- Google font preview, following Elementor's own Google Fonts setting
- Any CSS unit, unitless line heights and functions such as `clamp()`
- Saves to the active Elementor kit the way Elementor does, and refreshes its CSS cache

## Installation

1. Install and activate Elementor.
2. Copy the plugin to `wp-content/plugins/binaryplane-global-fonts-colors-for-elementor/`.
3. Activate it on the WordPress **Plugins** screen.

## Usage

1. In WordPress admin, go to **Elementor Globals**.
2. Switch between the **Typography** and **Colors** tabs.
3. Edit values inline in the table or use the controls to import/export data.
4. Export the current tab or all settings as JSON or CSV.
5. Use the Import button to load a JSON or CSV file, review the preview, and confirm import.

## Export formats

- `JSON`: downloads a structured payload with `fonts`, `colors`, and metadata.
- `CSV`: downloads a flat export suitable for spreadsheets with section markers for fonts and colors.

## Notes

- Only users with `manage_options` can access the admin page and export/import features.
- The plugin requires an active Elementor kit.
- On import the file wins: a blank value clears the value in the kit. Columns and styles that are not in the file are left alone.
- Elementor's built-in styles (Primary, Secondary, Text, Accent) can be edited but not deleted.
- Elementor 4 variables and global classes are never changed.
- Extra breakpoints (widescreen, laptop, tablet extra, mobile extra) are kept, exported and imported, but not shown in the table.
- Font previews are loaded from Google Fonts in the administrator's browser. See `readme.txt`.
- CSV imports must use the plugin's export format with `bnp_type:fonts` and `bnp_type:colors` sections.

## Coming next

A Pro add-on is in the works.

## License

GPL v2 or later
