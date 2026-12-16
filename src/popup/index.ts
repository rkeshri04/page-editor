import { api } from '../shared/browser';
import { sendToBackground, sendToTab } from '../shared/messages';

const status = document.getElementById('status')!;
const pick = document.getElementById('pick') as HTMLButtonElement;

async function activeTabId(): Promise<number | undefined> {
  const [tab] = await api.tabs.query({ active: true, currentWindow: true });
  return tab?.id;
}

pick.addEventListener('click', async () => {
  const tabId = await activeTabId();
  if (tabId === undefined) return;
  try {
    await sendToTab(tabId, { type: 'start-pick' });
    window.close();
  } catch {
    status.textContent = 'Cannot pick on this page. Try reloading it.';
  }
});

async function checkRoundTrips(): Promise<string[]> {
  const lines: string[] = [];
  const bg = await sendToBackground({ type: 'ping', from: 'popup' });
  lines.push(`background: ${bg.type}`);

  const tabId = await activeTabId();
  if (tabId === undefined) return [...lines, 'content: no active tab'];
  try {
    const content = await sendToTab(tabId, { type: 'content-ping' });
    lines.push(`content: ${content.type}`);
    pick.disabled = false;
  } catch {
    lines.push('content: not available on this page');
  }
  return lines;
}

checkRoundTrips().then(
  (lines) => (status.textContent = lines.join('\n')),
  (err) => (status.textContent = `error: ${String(err)}`),
);
