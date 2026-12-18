import { useState } from 'preact/hooks';
import { strings } from '../config/strings';
import { planFile } from '../domain/exportFile';
import { planService } from '../services';
import { canShareFiles, downloadText, shareText } from '../services/fileService';

/** Export (download) and, where the device supports it, Share for a stored plan. */
export function ExportButtons({ planId, onError }: { planId: string; onError?: (message: string) => void }) {
  const [share] = useState(canShareFiles);
  const run = (action: (name: string, text: string) => void | Promise<unknown>) => async () => {
    try {
      const plan = await planService.get(planId);
      if (!plan) throw new Error('missing');
      const { name, text } = planFile(plan);
      await action(name, text);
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
