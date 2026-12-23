import { strings } from '../../config/strings';
import { backupService } from '../../services';
import { recordBackup } from '../../services/backupState';
import { ExportButtons } from '../exportActions';
import { ImportPanel } from '../ImportPanel';

export function Data() {
  const t = strings.importUi;
  return (
    <>
      <section class="card" aria-labelledby="backup-title">
        <h2 id="backup-title">{t.exportBackupTitle}</h2>
        <p>{t.exportBackupText}</p>
        <div class="row wrap">
          <ExportButtons getFile={() => backupService.create()} onDone={recordBackup} />
        </div>
      </section>
      <ImportPanel onDone={() => undefined} />
    </>
  );
}
