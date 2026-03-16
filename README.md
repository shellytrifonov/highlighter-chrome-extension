# Universal Highlighter

Chrome extension for highlighting keywords on web pages. Useful for monitoring logs, tracking specific terms, or keeping an eye on dynamic content.

## What it does

- Create groups with custom colors
- Add keywords that get highlighted across all websites
- Set expiration times for temporary tracking
- Right-click any text to add it as a keyword
- See match counts on the current page
- Export/import your configuration

Keywords are case-insensitive and work on dynamically loaded content.

## Installation

1. Clone this repo
2. Open `chrome://extensions/`
3. Enable Developer mode
4. Click "Load unpacked" and select the folder

## Quick start

Click the extension icon, create a group, add some keywords. That's it. Highlights appear automatically.

Right-click selected text and choose "Add to Group" for faster keyword entry.

## Features worth mentioning

**Expiration dates** - Set a date/time for keywords to automatically stop highlighting. Good for temporary incidents or time-bound monitoring.

**Urgency mode** - Makes highlights pulse. Use sparingly for things that actually matter.

**Multi-keyword detection** - When text matches multiple keywords, you'll see a visual indicator.

**Export/Import** - Backup your config or share it with teammates.

## Files

```
highlights/
├── manifest.json     # Extension config
├── popup.html        # UI
├── popup.js          # UI logic
├── content.js        # Highlighting engine
├── background.js     # Context menu handler
└── styles.css        # Styles and animations
```

## Troubleshooting

**Nothing highlights** - Refresh the page after adding keywords. Check if they've expired.

**Slow performance** - Too many keywords or very common words can bog things down. Clean up expired ones.

**Context menu missing** - Make sure you have at least one group created.

## Development

Make changes, go to `chrome://extensions/`, hit refresh on the extension card.

Debug the popup by right-clicking the icon and choosing "Inspect popup". For content script debugging, just open DevTools on any page.
