/** Builds the MV3 manifest for a target browser. */
/** `sizes` are the icon pixel sizes the build produces (`icons/icon-<size>.png`). */
export function createManifest(target, version, sizes) {
  const icons = Object.fromEntries(sizes.map((size) => [size, `icons/icon-${size}.png`]));
  // Gray until a content script reports in (see `page-active`), so unsupported pages look disabled.
  const grayIcons = Object.fromEntries(sizes.map((size) => [size, `icons/gray-${size}.png`]));
  const base = {
    manifest_version: 3,
    name: 'Inspect Saver',
    version,
    description: "Saves your edits to a page's elements and re-applies them on every reload.",
    permissions: ['storage', 'activeTab'],
    icons,
    action: { default_title: 'Inspect Saver', default_popup: 'popup.html', default_icon: grayIcons },
    options_ui: { page: 'options.html', open_in_tab: true },
    content_scripts: [
      {
        matches: ['http://*/*', 'https://*/*'],
        js: ['content.js'],
        run_at: 'document_start',
        all_frames: false,
      },
    ],
  };

  // Chrome MV3 needs a service worker; Firefox MV3 only supports background scripts.
  if (target === 'firefox') {
    return {
      ...base,
      background: { scripts: ['background.js'] },
      browser_specific_settings: {
        gecko: {
          id: 'inspect-saver@local',
          strict_min_version: '115.0',
          // Declares that nothing leaves the device.
          data_collection_permissions: { required: ['none'] },
        },
      },
    };
  }
  return { ...base, background: { service_worker: 'background.js' } };
}
