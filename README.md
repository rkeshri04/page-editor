# Inspect Saver

A Chrome and Firefox extension that saves your edits to a page's elements and re-applies them on every reload, until you clear them. Change a heading, swap an image, restyle a button, disable a link, or remove a banner once, and the page keeps looking that way.

Everything runs on your device. The extension has no network access and sends nothing anywhere. Edits are kept in the browser's local extension storage.

## Install

You need [Node.js](https://nodejs.org) 20 or newer.

```sh
git clone <this repository>
cd inspect-saver
npm install
npm run build
```

The build writes two folders: `dist/chrome` and `dist/firefox`.

### Chrome (and other Chromium browsers)
1. Open `chrome://extensions` and turn on **Developer mode**.
2. Click **Load unpacked** and choose the `dist/chrome` folder.
3. Pin the Inspect Saver icon from the puzzle-piece menu.

### Firefox
- Quick way: `npm run firefox` opens a fresh Firefox with the extension loaded.
- Your own Firefox: open `about:debugging#/runtime/this-firefox`, click **Load Temporary Add-on**, and choose `dist/firefox/manifest.json`. Temporary add-ons are removed when Firefox closes.

Reload any page that was open before you installed the extension. The toolbar icon is gray on pages where the extension can't run (browser pages, the extension store) and colored elsewhere. The popup follows your browser's light or dark theme.

## Use

1. Open a site and click the toolbar icon, then **Pick element**.
2. Hover to highlight, click to choose. **↑ Parent** and **↓ Child** (or the arrow keys) adjust the choice. Esc cancels.
3. Change the text, picture (paste a link or upload an image), attributes or inline styles in the panel, or tick **Disable click / link** or **Hide this element**. The page updates as you type.
4. **Save**. Reload the page and the edit is still there.

The toolbar popup lists what is saved for the current site. For each element you can switch it on or off (hiding and other changes have separate switches), change where it applies (**Whole site**, **This path** or **Exact URL**), edit it again, or delete it. **Clear site** and **Clear all** ask for a second click to confirm. Toggles and scope changes take effect the next time a page loads.

If the site changes its markup and an edit can no longer find its element, the popup shows "Target not found on this page" for it. The extension tries several ways to find an element (CSS selector, then attribute and text matches, then its position), so small page changes are usually fine.

### Export and import
Popup → **Export / import** opens a page where you can save every edit to a JSON file and load it back, for example to back up, or move edits to another browser. Importing adds edits and skips ones already saved, so it is safe to run twice. Reload open pages afterwards.

## Limits
- Only the top page of a tab. Content inside iframes is not edited.
- Elements inside shadow DOM are not reachable.
- Text can be edited on elements that have no child elements (a heading, a link, a button label). Parent elements keep their children.
- An element's inline style is edited, not the site's stylesheets.
- Pictures: `<img>`, `<picture>`, inline SVG logos, SVG `<image>`, video posters and CSS backgrounds (including ones set by a site's stylesheet) can be swapped for a link or an uploaded image (up to 1 MB, stored with the edit). If you pick a container, the editor offers the pictures inside it. Pictures drawn by `::before` / `::after` are not supported yet. Sites with a strict Content-Security-Policy may block uploaded images.
- Pages that are not http or https (browser pages, the extension store, `file:` URLs) cannot be edited.
- Edits are not synced between devices; use export and import.
- Hiding keeps the element in the page (`display: none`), so it can't break the site's own scripts. Edits are re-applied whenever the page changes (closely for the first 20 seconds, then at most once a second).

## Develop
- `npm run build`: typecheck and build both browsers.
- `npm run dev`: rebuild on change (reload the extension in the browser afterwards).
- `npm test`: unit tests.
- `npm run package`: build a Firefox `.zip` into `dist/zip`.

Project layout: `src/shared` (edit format, selectors, apply logic, storage, messages), `src/content` (page script: apply engine, picker, editor panel), `src/popup`, `src/options`, `src/background`, `scripts` (build and manifest).
