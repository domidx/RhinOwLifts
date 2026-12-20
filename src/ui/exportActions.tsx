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

/** The same two actions as data, for an action bar. */
export function exportActions(getFile: () => Promise<ExportFile | undefined>, onError?: (message: string) => void): Action[] {
  const share = canShareFiles();
  const run = (action: (name: string, text: string) => void | Promise<unknown>) => async () => {
    try {
      const file = await getFile();
      if (!file) throw new Error('missing');
      await action(file.name, file.text);
    } catch {
      onError?.(strings.plansUi.exportFailed);
    }
  };
  return [
    { key: 'export', label: strings.plansUi.export, onClick: () => void run(downloadText)() },
    ...(share ? [{ key: 'share', label: strings.plansUi.share, onClick: () => void run(shareText)() }] : []),
  ];
}

/** Export (download) and, where the device supports it, Share. `getFile` produces the file on demand. */
export function ExportButtons({
  getFile,
  onError,
}: {
  getFile: () => Promise<ExportFile | undefined>;
  onError?: (message: string) => void;
}) {
  const [share] = useState(canShareFiles);
  const run = (action: (name: string, text: string) => void | Promise<unknown>) => async () => {
    try {
      const file = await getFile();
      if (!file) throw new Error('missing');
      await action(file.name, file.text);
    } catch {
      onError?.(strings.plansUi.exportFailed);
    }
  };
  return (
    <>
      <button type="button" class="button secondary" onClick={() => void run(downloadText)()}>
        {strings.plansUi.export}
      </button>
      {share && (
        <button type="button" class="button secondary" onClick={() => void run(shareText)()}>
          {strings.plansUi.share}
        </button>
      )}
    </>
  );
}

export const planExport = (planId: string) => async (): Promise<ExportFile | undefined> => {
  const plan = await planService.get(planId);
  return plan && planFile(plan);
};
