<div align="center">

<img src="docs/icon.svg" width="72" alt="">

# Page Editor

**Change a web page once, and keep it that way.**

[**Install it**](#install)

Like "Inspect element" for Chrome and Firefox, except your changes are saved and come back on every reload.

![TypeScript](https://img.shields.io/badge/TypeScript-strict-3178c6)
![Manifest V3](https://img.shields.io/badge/Manifest-V3-1a73e8)
![Chrome](https://img.shields.io/badge/Chrome-supported-4285f4)
![Firefox](https://img.shields.io/badge/Firefox-%E2%89%A5_115-ff7139)
![License](https://img.shields.io/badge/license-MIT-339933)

<br>

<img src="docs/screenshots/before.png" width="49%" alt="A coffee shop page as it loads, with a shipping banner and an orange button">
<img src="docs/screenshots/after.png" width="49%" alt="The same page after a reload with saved edits: new heading, green button, banner hidden">

<sub>Before, and after a plain reload with saved edits.</sub>

</div>

## Why

Changes made in your browser's developer tools are gone as soon as you reload. Page Editor keeps them. Rewrite a heading, swap an image, restyle a button or hide a banner, and the page stays that way until you clear it. There's no account and no code to write.

## Features

- **Point and click.** Pick any element and edit it in a panel, with a live preview.
- **Text, attributes and inline styles.** Change what a page says and how it looks.
- **Pictures.** Swap images, logos, posters and backgrounds for a link or an upload.
- **Hide or disable.** Remove a banner from view, or stop a link or button from doing anything.
- **Your choice of scope.** Apply an edit to the whole site, one path or one exact URL.
- **Survives page changes.** Several ways of finding each element, so small markup changes are usually fine.
- **Works with web components**, including elements inside shadow DOM.
- **Export and import** your edits as a JSON file.
- **Private.** No network access and no analytics. Edits stay on your device.

## How to use it

<img src="docs/screenshots/editor.png" alt="The editor panel open on a paragraph, with new text typed in">

1. Open a site, click the toolbar icon, then **Pick element**.
2. Hover to highlight, and click to choose.
3. In the panel, change the text, the picture, attributes or inline styles, or tick **Disable click / link** or **Hide this element**. The page updates as you type.
4. Click **Save**. Reload the page and the edit is still there.

While picking:

| Key | Action |
|---|---|
| <kbd>↑</kbd> <kbd>↓</kbd> | Choose the parent or child element |
| <kbd>Enter</kbd> | Pick the highlighted element |
| <kbd>Esc</kbd> | Cancel |

### The saved list

<p align="center"><img width="300" src="docs/screenshots/popup.png" alt="The toolbar popup listing saved edits with on/off switches"></p>

The popup lists everything saved for the current site. For each element you can:

- **Switch it on or off.** An element with both a hide and other changes gets two switches.
- **Change where it applies:** **Whole site**, **This path** or **Exact URL**.
- **Edit** it again, or **Delete** it.

**Clear site** and **Clear all** ask for a second click to confirm. Switches and scope changes apply the next time a page loads.

If a site changes its markup and an edit can't find its element any more, the popup says "Target not found on this page".

**Export / import** saves all your edits to a JSON file and loads them back, for backups or for moving between browsers and computers. Importing adds edits and skips ones you already have, so it is safe to do twice. Reload open pages afterwards.

## Install

The extension is not in any browser store. You load it yourself, which takes about a minute.

**Get the files** in one of two ways:

- **Download a release** (no tools needed): get `page-editor-chrome-<version>.zip` or `page-editor-firefox-<version>.zip` from the [Releases page](https://github.com/rkeshri04/page-editor/releases).
- **Build it yourself** with [Node.js](https://nodejs.org) 20 or newer:

  ```sh
  git clone https://github.com/rkeshri04/page-editor.git
  cd page-editor
  npm install
  npm run build     # writes dist/chrome and dist/firefox
  ```

### Chrome, Edge, Brave and other Chromium browsers

1. Unzip the Chrome zip into a folder you will keep (or use `dist/chrome`). The browser reads the extension from this folder every time it starts, so don't delete or move it.
2. Open `chrome://extensions` (`edge://extensions` in Edge) and turn on **Developer mode**.
3. Click **Load unpacked** and choose that folder.
4. Pin the Page Editor icon from the puzzle-piece menu.

To update later, replace the files in the folder and click the reload arrow on the extension's card.

### Firefox

Regular Firefox only keeps add-ons that Mozilla has signed, so pick the option that fits.

| Option | Stays installed? | Works in |
|---|---|---|
| Signed `.xpi` file | Yes | Any Firefox |
| Temporary add-on | Until Firefox closes | Any Firefox |
| Unsigned install | Yes | Developer Edition, Nightly, ESR |

<details>
<summary><b>Signed file</b></summary>

If the release has an `.xpi` file, download it and open it in Firefox (or drag it into a Firefox window), then click **Add**. If there isn't one, you can [sign your own copy](#sign-it-yourself-firefox) for free.

</details>

<details>
<summary><b>Temporary add-on</b></summary>

Open `about:debugging#/runtime/this-firefox`, click **Load Temporary Add-on**, and choose the `manifest.json` inside the unzipped Firefox folder (or `dist/firefox/manifest.json`). You repeat this each time Firefox restarts.

If you built it yourself, `npm run firefox` opens a fresh Firefox with the extension already loaded.

</details>

<details>
<summary><b>Unsigned install</b></summary>

In [Firefox Developer Edition](https://www.mozilla.org/firefox/developer/), Nightly or ESR, open `about:config` and set `xpinstall.signatures.required` to `false`. Then open `about:addons`, click the gear, choose **Install Add-on From File**, and pick the Firefox zip. Regular Firefox does not allow this setting.

</details>

After installing, reload any page that was already open. The toolbar icon is gray on pages where the extension can't run (browser pages, extension stores) and colored everywhere else.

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
4. After a minute or two, the signed `.xpi` file appears in `dist/signed/`. Open it in Firefox and click **Add**.

Each signing needs a version number Mozilla hasn't seen, so raise `version` in `package.json` before signing again. Don't share or commit your keys. If you fork the project, also change `gecko.id` in `scripts/manifest.mjs` to your own (for example `page-editor@yourname`), because an id can only be signed by one account.

## How it works

```mermaid
flowchart LR
  A[Pick an element] --> B[Edit and preview]
  B --> C[Saved in storage.local]
  C --> D[Page reloads]
  D --> E[Edits applied again]
```

Each edit records how to find its element and what to change. When a page loads, the extension applies the matching edits, and applies them again whenever the site redraws that part of the page.

Hidden elements and `::before` / `::after` pictures are applied before the page is drawn, and a swapped picture stays invisible until it is in place (at most 1.5 seconds), so the original doesn't flash on reload. Other edits are re-applied as the page changes (closely for the first 20 seconds, then at most once a second) and can show the original for a moment first.

## Limits

**Works on**

- The text of an element. If it also has child elements, only its own text changes and the children are kept.
- Attributes and inline styles.
- Hiding an element, and disabling clicks on a link or button.
- Pictures: `<img>`, `<picture>`, inline SVG logos, SVG `<image>`, video posters and CSS backgrounds (including ones set by the site's stylesheet). Uploads can be up to 1 MB. If you pick a container, the editor offers the pictures inside it. Pictures drawn by `::before` / `::after`, including icon-font glyphs, can be replaced too.
- Elements inside shadow DOM, except their `::before` / `::after` pictures.

**Doesn't work on**

- Content inside iframes.
- A site's stylesheets: only the element's own inline style is edited.
- `list-style-image`, `border-image`, `content: url()` on normal elements, and canvas.
- Pages that are not http or https: browser pages, extension stores and `file:` URLs.
- Syncing between devices. Use export and import.

**Good to know**

- Some sites have a Content-Security-Policy that only allows images from certain hosts, and sometimes blocks uploads (`data:` links). The browser then refuses the picture, and the editor tells you. Try the other way: upload instead of a link, or the reverse. The extension asks for no network permission to get around a site's policy.
- Hiding uses `display: none`, so the element stays in the page and the site's own scripts don't break.

## Privacy

- No network access and no analytics. The manifest asks only for `storage` and `activeTab`, plus a content script on http and https pages so edits can be re-applied.
- Edits live in `storage.local`. Only the background script writes to it.
- One thing to know: to draw the very first frame of a reload with your edits in place, the extension leaves the page's rule text in that tab's session storage while the page unloads, and removes it as soon as the next load starts. The site's own code could read it during that moment. So an uploaded picture is not fully private from the site you used it on. The editor shows a short tip not to upload private photos.

## Develop

| Command | What it does |
|---|---|
| `npm run build` | Typechecks and builds both browsers into `dist/` |
| `npm run dev` | Rebuilds on change (reload the extension in the browser afterwards) |
| `npm test` | Runs the unit tests |
| `npm run package` | Builds, then writes both zip files to `dist/zip` |
| `npm run sign` | Builds, then has Mozilla sign the Firefox build privately into `dist/signed` (needs your API keys) |
| `npm run firefox` | Launches Firefox with the extension loaded |

| Folder | Contents |
|---|---|
| `src/shared` | Edit format, selectors, apply logic, storage, messages |
| `src/content` | Page script: apply engine, picker, editor panel |
| `src/popup`, `src/options` | The toolbar popup and the export / import page |
| `src/background` | The background worker |
| `scripts` | Build and manifest |
| `test-pages` | Pages for manual checks |

## License

[MIT](LICENSE)
