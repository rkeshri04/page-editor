/** Builds the MV3 manifest for a target browser. */
export function createManifest(target, version) {
  const base = {
    manifest_version: 3,
    name: 'Inspect Saver',
    version,
    description: "Saves your edits to a page's elements and re-applies them on every reload.",
    permissions: ['storage', 'activeTab'],
    action: { default_title: 'Inspect Saver', default_popup: 'popup.html' },
    content_scripts: [
      {
        matches: ['http://*/*', 'https://*/*'],
        js: ['content.js'],
        run_at: 'document_start',
      },
    ],
  };

  // Chrome MV3 needs a service worker; Firefox MV3 only supports background scripts.
  if (target === 'firefox') {
    return {
      ...base,
      background: { scripts: ['background.js'] },
      browser_specific_settings: {
        gecko: { id: 'inspect-saver@local', strict_min_version: '115.0' },
      },
    };
  }
  return { ...base, background: { service_worker: 'background.js' } };
}
