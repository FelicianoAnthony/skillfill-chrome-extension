# App Filler

Chrome extension that auto-fills job application skills fields. Hover over a section, click to fill.

## Features

- **Skills list** with autocomplete powered by ESCO, Lightcast, and O*NET APIs
- **Paste support** — paste a comma/newline-separated list of skills to add them all at once
- **Customizable field matching keys** — define which form fields to target
- **Hover-and-click fill** — activate fill mode, hover over a page section, click to fill matching fields
- **Smart field detection** — handles tag/combobox inputs (Workday, LinkedIn), dropdowns, textareas, and plain text fields
- **Per-field-type strategies** — tag inputs get skills entered one at a time; textareas get comma-separated lists; selects get matched options
- **Color-coded notifications** — green when all skills added, amber for partial, red when nothing matched

## Install

1. Open `chrome://extensions`
2. Enable **Developer mode**
3. Click **Load unpacked** and select this folder
4. Pin the extension to the toolbar

## Usage

1. Click the extension icon to open the popup
2. Add your skills using the autocomplete input
3. (Optional) Add custom field matching keys
4. Navigate to a job application page
5. Click **Fill Mode** — the page enters hover-to-fill mode
6. Hover over the section containing the skills field and click to fill
7. Press **Esc** to exit fill mode

## Project Structure

```
├── manifest.json          # MV3 extension manifest
├── background.js          # Service worker
├── content/
│   ├── fieldMatcher.js    # Field detection, matching, and fill logic
│   ├── content.js         # Hover-to-fill UI and content script
│   └── content.css        # Overlay and tooltip styles
├── popup/
│   ├── popup.html         # Extension popup UI
│   ├── popup.js           # Skills/keys management, autocomplete
│   └── popup.css          # Popup styles
├── shared/
│   └── skillsApi.js       # ESCO/Lightcast/O*NET skill search API
└── icons/                 # Extension icons
```
