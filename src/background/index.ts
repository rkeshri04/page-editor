import { onMessage } from '../shared/messages';

// Message router. Storage access will live here from Phase 2.
onMessage((message) => {
  if (message.type === 'ping') return { type: 'pong', from: 'background', echo: message.from };
  return undefined;
});
