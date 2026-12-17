import { api } from '../shared/browser';
import { onMessage } from '../shared/messages';
import { createStore } from '../shared/storage';

const store = createStore(api.storage.local);

// Message router and the only place that touches storage.
onMessage((message) => {
  switch (message.type) {
    case 'ping':
      return { type: 'pong', from: 'background', echo: message.from };
    case 'edits-for-url':
      return store.listForUrl(message.url, true);
    case 'edits-list':
      return store.listByOrigin(message.origin);
    case 'edit-add':
      return store.add(message.edit).then(() => ({ ok: true as const }));
    case 'edit-update':
      return store.update(message.origin, message.id, message.patch);
    case 'edit-remove':
      return store.remove(message.origin, message.id).then(() => ({ ok: true as const }));
    case 'edits-clear':
      return (message.origin ? store.clearOrigin(message.origin) : store.clearAll()).then(() => ({ ok: true as const }));
    case 'edits-all':
      return store.listAll();
    case 'edits-import':
      return store.importEdits(message.edits);
    default:
      return undefined;
  }
});
