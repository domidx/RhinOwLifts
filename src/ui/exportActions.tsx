import { useState } from 'preact/hooks';
import type { Action } from './ActionBar';
import { strings } from '../config/strings';
import { planFile } from '../domain/exportFile';
import { planService } from '../services';
import { canShareFiles, downloadText, shareText } from '../services/fileService';

export interface ExportFile {
  name: string;
  text: string;
}

/** The same two actions as data, for an action bar. `onDone` is not called when the share sheet is closed. */
export function exportActions(
  getFile: () => Promise<ExportFile | undefined>,
  onError?: (message: string) => void,
  onDone?: () => void,
): Action[] {
  const share = canShareFiles();
  const run = (action: (name: string, text: string) => void | Promise<boolean>) => async () => {
    try {
      const file = await getFile();
      if (!file) throw new Error('missing');
      if ((await action(file.name, file.text)) !== false) onDone?.();
    } catch {
      onError?.(strings.plansUi.exportFailed);
    }
  };
  return [
    { key: 'export', label: strings.plansUi.export, onClick: () => void run(downloadText)() },
    ...(share ? [{ key: 'share', label: strings.plansUi.share, onClick: () => void run(shareText)() }] : []),
  ];
}

/** The same actions as plain buttons, outside an action bar. `getFile` produces the file on demand. */
export function ExportButtons({ getFile, onDone }: { getFile: () => Promise<ExportFile | undefined>; onDone?: () => void }) {
  const [error, setError] = useState('');
  return (
    <>
      {exportActions(getFile, setError, onDone).map((a) => (
        <button key={a.key} type="button" class="button secondary" onClick={a.onClick}>
          {a.label}
        </button>
      ))}
      {error && <p role="alert">{error}</p>}
    </>
  );
}

export const planExport = (planId: string) => async (): Promise<ExportFile | undefined> => {
  const plan = await planService.get(planId);
  return plan && planFile(plan);
};
