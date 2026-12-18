# Page Editor

Change a web page once, and keep it that way.

Page Editor is a Chrome and Firefox extension. It works like your browser's "Inspect element", except your changes are **saved** and put back every time the page reloads. Rewrite a heading, swap an image, restyle a button, disable a link, or hide a banner, and the page stays that way until you clear it.

Everything stays on your device. The extension has no network access and sends nothing anywhere. Edits are kept in the browser's local extension storage.

| Before | After |
|---|---|
| ![A coffee shop page as it loads](docs/screenshots/before.png) | ![The same page after saved edits: new heading, green button, banner hidden](docs/screenshots/after.png) |

The "after" page is a plain reload. The heading text, the button text and color, and the hidden banner all came back on their own.

## Contents
- [Install](#install)
- [How to use it](#how-to-use-it)
- [Move edits to another browser](#move-edits-to-another-browser)
- [What it can and can't do](#what-it-can-and-cant-do)
- [Privacy](#privacy)
- [Develop](#develop)
- [License](#license)

## Install

The extension is not in any browser store. You load it yourself, which takes about a minute. There are two ways to get the files.

### Option A: download a release (no tools needed)
1. Open the [Releases page](https://github.com/rkeshri04/page-editor/releases) and download `page-editor-chrome-<version>.zip` or `page-editor-firefox-<version>.zip`.
2. Follow the steps for your browser below.

### Option B: build it yourself
You need [Node.js](https://nodejs.org) 20 or newer.

```sh
git clone https://github.com/rkeshri04/page-editor.git
cd page-editor
npm install
npm run build
```

This writes two folders, `dist/chrome` and `dist/firefox`. To make the zip files from Option A instead, run `npm run package`; they appear in `dist/zip`.

### Chrome, Edge, Brave and other Chromium browsers
1. Unzip the Chrome zip into a folder you will keep (or use `dist/chrome` from Option B). The browser reads the extension from this folder every time it starts, so don't delete or move it.
2. Open `chrome://extensions` (`edge://extensions` in Edge) and turn on **Developer mode**.
3. Click **Load unpacked** and choose that folder.
4. Pin the Page Editor icon from the puzzle-piece menu.

To update later, replace the files in the folder and click the reload arrow on the extension's card.

### Firefox
Regular Firefox only keeps add-ons that Mozilla has signed, so pick one:

- **Signed file (permanent, regular Firefox):** if the release has an `.xpi` file, download it and open it in Firefox (or drag it into a Firefox window), then click **Add**. It stays installed and survives restarts.
- **Sign your own copy (free):** Mozilla signs add-ons for personal use without listing them in the store. See [Sign it yourself](#sign-it-yourself-firefox) below.
- **Temporary (any Firefox, no signing):** open `about:debugging#/runtime/this-firefox`, click **Load Temporary Add-on**, and choose the `manifest.json` inside the unzipped Firefox folder (or `dist/firefox/manifest.json`). It is removed when Firefox closes, so you repeat this each time.
- **Permanent without signing ([Firefox Developer Edition](https://www.mozilla.org/firefox/developer/), Nightly or ESR):** open `about:config`, set `xpinstall.signatures.required` to `false`, then open `about:addons`, click the gear, choose **Install Add-on From File**, and pick the Firefox zip. Regular Firefox does not allow this setting.
- **Just trying it:** `npm run firefox` opens a fresh Firefox with the extension already loaded (needs Option B).

After installing, reload any page that was already open. The toolbar icon is gray on pages where the extension can't run (browser pages, extension stores) and colored everywhere else. The popup follows your browser's light or dark theme.

### Sign it yourself (Firefox)
Signing is free, private and automatic. It is not a store listing: nobody can find or see the add-on.

1. Create a free account at [addons.mozilla.org](https://addons.mozilla.org).
2. Open the [API keys page](https://addons.mozilla.org/developers/addon/api/key/) and click **Generate new credentials**. You get a **JWT issuer** (the key) and a **JWT secret**.
3. In a terminal, in the project folder (after `npm install`):
   ```sh
   export WEB_EXT_API_KEY="<JWT issuer>"
   export WEB_EXT_API_SECRET="<JWT secret>"
   npm run sign
   ```
4. After a minute or two, the signed file appears in `dist/signed/` as an `.xpi`. Open it in Firefox and click **Add**.

Each signing needs a version number Mozilla hasn't seen, so raise `version` in `package.json` before signing again. Don't share or commit your keys. If you fork the project, also change `gecko.id` in `scripts/manifest.mjs` to your own (for example `page-editor@yourname`), because an id can only be signed by one account.

## How to use it

![The editor panel open on a paragraph, with new text typed in](docs/screenshots/editor.png)

1. Open a site and click the toolbar icon, then **Pick element**.
2. Hover to highlight, and click to choose. **↑ Parent** and **↓ Child** (or the arrow keys) move the choice up or down the page. **Esc** cancels.
3. In the panel, change the text, the picture (paste a link or upload an image), attributes or inline styles. Or tick **Disable click / link** or **Hide this element**. The page updates as you type.
4. Click **Save**. Reload the page and the edit is still there.

### The saved list

![The toolbar popup listing saved edits with on/off switches](docs/screenshots/popup.png)

The popup lists everything saved for the current site. For each element you can:
- **Switch it on or off.** An element with both a hide and other changes gets two switches.
- **Change where it applies:** **Whole site**, **This path** or **Exact URL**.
- **Edit** it again, or **Delete** it.

**Clear site** and **Clear all** ask for a second click to confirm. Switches and scope changes apply the next time a page loads.

If a site changes its markup and an edit can't find its element any more, the popup says "Target not found on this page". The extension tries several ways to find an element (CSS selector, then attributes and text, then position), so small page changes are usually fine.

## Move edits to another browser
Popup → **Export / import** opens a page where you can save all your edits to a JSON file and load them back. Use it for backups or to move edits between browsers or computers. Importing adds edits and skips ones you already have, so it is safe to do twice. Reload open pages afterwards.

## What it can and can't do

**Works on**
- Text of elements with no child elements (a heading, a link, a button label).
- Attributes and inline styles.
- Hiding an element, and disabling clicks on a link or button.
- Pictures: `<img>`, `<picture>`, inline SVG logos, SVG `<image>`, video posters and CSS backgrounds (including ones set by the site's stylesheet). Swap in a link or an uploaded image (up to 1 MB). If you pick a container, the editor offers the pictures inside it. Pictures drawn by `::before` / `::after`, including icon-font glyphs, can be replaced too.

**Doesn't work on**
- Content inside iframes, and elements inside shadow DOM.
- Parent elements' text (their children are kept).
- A site's stylesheets: only the element's own inline style is edited.
- `list-style-image`, `border-image`, `content: url()` on normal elements, and canvas.
- Pages that are not http or https: browser pages, extension stores and `file:` URLs.
- Syncing between devices. Use export and import.

**Good to know**
- Some sites have a Content-Security-Policy that only allows images from certain hosts, and sometimes blocks uploads (`data:` links). The browser then refuses the picture, and the editor tells you. Try the other way: upload instead of a link, or the reverse. The extension asks for no network permission to get around a site's policy.
- Hiding uses `display: none`, so the element stays in the page and the site's own scripts don't break.
- Hidden elements and `::before` / `::after` pictures are applied before the page is drawn, and a swapped picture stays invisible until it is applied (at most 1.5 seconds), so the original doesn't flash on reload. Other edits are re-applied whenever the page changes (closely for the first 20 seconds, then at most once a second) and can show the original for a moment first.

## Privacy
- No network access and no analytics. The manifest asks only for `storage` and `activeTab`, plus a content script on http and https pages so edits can be re-applied.
- Edits live in `storage.local`. Only the background script writes to it.
- One thing to know: to draw the very first frame of a reload with your edits in place, the extension leaves the page's rule text in that tab's session storage while the page unloads, and removes it as soon as the next load starts. The site's own code could read it during that moment. So an uploaded picture is not fully private from the site you used it on. The editor shows a short tip not to upload private photos.

## Develop
- `npm run build`: typecheck and build both browsers into `dist/`.
- `npm run dev`: rebuild on change (reload the extension in the browser afterwards).
- `npm test`: unit tests.
- `npm run package`: build, then write `dist/zip/page-editor-chrome-<version>.zip` and `page-editor-firefox-<version>.zip`.
- `npm run sign`: build, then have Mozilla sign the Firefox build privately (unlisted) into `dist/signed`. Needs your API keys, see above.
- `npm run firefox`: launch Firefox with the extension loaded.

Layout: `src/shared` (edit format, selectors, apply logic, storage, messages), `src/content` (page script: apply engine, picker, editor panel), `src/popup`, `src/options`, `src/background`, `scripts` (build and manifest), `test-pages` (pages for manual checks), `docs/screenshots` (the images above).

## License
[MIT](LICENSE)
