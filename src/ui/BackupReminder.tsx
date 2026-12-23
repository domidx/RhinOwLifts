import { useState } from 'preact/hooks';
import { strings } from '../config/strings';
import { backupDue } from '../domain/backupReminder';
import type { TrainingLog } from '../domain/types';
import { backupService, syncService } from '../services';
import { readBackupState, recordBackup, snoozeBackupReminder } from '../services/backupState';
import { useSync } from '../sync/syncService';
import { ExportButtons } from './exportActions';

const t = strings.backupReminder;

/** Shown on Today when the data exists only on this device and has not been backed up for a while. */
export function BackupReminder({ logs }: { logs: TrainingLog[] }) {
  const { account } = useSync(syncService);
  const [state, setState] = useState<'ask' | 'saved' | 'later'>('ask');
  if (account || state === 'later') return null;
  if (state === 'saved') return <p role="status" class="status">{t.done}</p>;
  if (!backupDue(logs, readBackupState(), new Date().toISOString())) return null;
  return (
    <section class="card" aria-labelledby="backup-reminder">
      <h2 id="backup-reminder">{t.title}</h2>
      <p>{t.text}</p>
      <div class="row wrap">
        <ExportButtons
          getFile={() => backupService.create()}
          onDone={() => {
            recordBackup();
            setState('saved');
          }}
        />
        <button
          type="button"
          class="link"
          onClick={() => {
            snoozeBackupReminder();
            setState('later');
          }}
        >
          {t.later}
        </button>
      </div>
    </section>
  );
}
