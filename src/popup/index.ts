import { api } from '../shared/browser';
import { sendToBackground, sendToTab } from '../shared/messages';

const status = document.getElementById('status')!;

async function checkRoundTrips(): Promise<string[]> {
  const lines: string[] = [];
  const bg = await sendToBackground({ type: 'ping', from: 'popup' });
  lines.push(`background: ${bg.type}`);

  const [tab] = await api.tabs.query({ active: true, currentWindow: true });
  if (tab?.id === undefined) return [...lines, 'content: no active tab'];
  try {
    const content = await sendToTab(tab.id, { type: 'content-ping' });
    lines.push(`content: ${content.type}`);
  } catch {
    lines.push('content: not available on this page');
  }
  return lines;
}

checkRoundTrips().then(
  (lines) => (status.textContent = lines.join('\n')),
  (err) => (status.textContent = `error: ${String(err)}`),
);
