import { sendToBackground } from '../shared/messages';
import { parseImport, serializeEdits } from '../shared/transfer';

const exportButton = document.getElementById('export') as HTMLButtonElement;
const importInput = document.getElementById('import') as HTMLInputElement;
const count = document.getElementById('count')!;
const message = document.getElementById('message')!;

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`;

function say(text: string, isError = false): void {
  message.textContent = text;
  message.className = isError ? 'error' : '';
}

async function refresh(): Promise<void> {
  const edits = await sendToBackground({ type: 'edits-all' });
  const sites = new Set(edits.map((e) => e.origin)).size;
  count.textContent = `${plural(edits.length, 'inspect element')} saved on ${plural(sites, 'site')}.`;
  exportButton.disabled = edits.length === 0;
}

exportButton.addEventListener('click', async () => {
  const edits = await sendToBackground({ type: 'edits-all' });
  const link = document.createElement('a');
  link.href = URL.createObjectURL(new Blob([serializeEdits(edits)], { type: 'application/json' }));
  link.download = `inspect-saver-${new Date().toISOString().slice(0, 10)}.json`;
  link.click();
  URL.revokeObjectURL(link.href);
  say(`Exported ${plural(edits.length, 'inspect element')}.`);
});

importInput.addEventListener('change', async () => {
  const file = importInput.files?.[0];
  importInput.value = '';
  if (!file) return;
  try {
    const { added, skipped } = await sendToBackground({ type: 'edits-import', edits: parseImport(await file.text()) });
    say(`Imported ${plural(added, 'inspect element')}${skipped ? `, skipped ${skipped} already saved` : ''}. Reload open pages to apply them.`);
    await refresh();
  } catch (err) {
    say(err instanceof Error ? err.message : String(err), true);
  }
});

refresh().catch((err) => say(`error: ${String(err)}`, true));
