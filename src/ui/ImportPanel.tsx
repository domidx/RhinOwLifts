import { useRef, useState } from 'preact/hooks';
import { strings } from '../config/strings';
import { formatIssue, type Issue } from '../domain/errors';
import { MAX_BYTES, parseFile } from '../domain/importFile';
import { planWarnings } from '../domain/validate';
import type { Plan } from '../domain/types';
import { planService, storage } from '../services';
import type { ImportMode } from '../services/planService';

const t = strings.importUi;

type Checked = { plan: Plan; warnings: string[]; exists: boolean };

/** Import from a file, drag and drop or pasted text: parse, validate, summarise, resolve conflicts, confirm. */
export function ImportPanel({ onDone }: { onDone: (plan: Plan) => void }) {
  const [text, setText] = useState('');
  const [issues, setIssues] = useState<Issue[]>([]);
  const [checked, setChecked] = useState<Checked>();
  const [mode, setMode] = useState<ImportMode>('replace');
  const [dragging, setDragging] = useState(false);
  const [message, setMessage] = useState('');
  const input = useRef<HTMLInputElement>(null);

  const check = async (source: string) => {
    setChecked(undefined);
    setMessage('');
    const parsed = parseFile(source);
    if (!parsed.ok) return setIssues(parsed.issues);
    if (parsed.type !== 'training-plan') return setIssues([{ path: '', message: strings.importErrors.logNotYet }]);
    setIssues([]);
    try {
      const exists = (await storage.getPlan(parsed.value.id)) !== undefined;
      setMode(exists ? 'replace' : 'new');
      setChecked({ plan: parsed.value, warnings: planWarnings(parsed.value), exists });
    } catch {
      setMessage(strings.status.storageError);
    }
  };

  const readFile = async (file: File) => {
    if (file.size > MAX_BYTES.other) return setIssues([{ path: '', message: strings.importErrors.tooLarge(50) }]);
    const source = await file.text();
    setText('');
    await check(source);
  };

  const confirm = async () => {
    if (!checked) return;
    try {
      const saved = await planService.importPlan(checked.plan, mode);
      setChecked(undefined);
      setMessage(t.done(saved.name));
      onDone(saved);
    } catch {
      setMessage(t.failed);
    }
  };

  return (
    <section class="card" aria-label={t.title}>
      <h2>{t.title}</h2>
      <div
        class={`drop${dragging ? ' over' : ''}`}
        onDragOver={(e) => {
          e.preventDefault();
          setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDragging(false);
          const file = e.dataTransfer?.files[0];
          if (file) void readFile(file);
        }}
      >
        <p>{t.drop}</p>
        <button type="button" class="button secondary" onClick={() => input.current?.click()}>
          {t.chooseFile}
        </button>
        <input
          ref={input}
          type="file"
          hidden
          accept=".json,application/json"
          aria-label={t.chooseFile}
          onChange={(e) => {
            const file = e.currentTarget.files?.[0];
            if (file) void readFile(file);
            e.currentTarget.value = '';
          }}
        />
      </div>
      <div class="field">
        <label for="paste">{t.pasteLabel}</label>
        <textarea id="paste" rows={4} value={text} onInput={(e) => setText(e.currentTarget.value)} />
        <button type="button" class="button secondary" disabled={!text.trim()} onClick={() => void check(text)}>
          {t.check}
        </button>
      </div>
      {issues.length > 0 && (
        <div role="alert" class="issues">
          <p>
            <strong>{t.errors}</strong>
          </p>
          <ul>
            {issues.slice(0, 20).map((issue, i) => (
              <li key={i}>
                <code>{formatIssue(issue)}</code>
              </li>
            ))}
          </ul>
        </div>
      )}
      {checked && (
        <div class="summary">
          <p>
            <strong>
              {t.summary(
                checked.plan.name,
                checked.plan.weeks.length,
                checked.plan.weeks.reduce((n, w) => n + w.days.filter((d) => d.rest !== true).length, 0),
              )}
            </strong>
          </p>
          {checked.warnings.length > 0 && (
            <>
              <p>{t.warnings}</p>
              <ul>
                {checked.warnings.map((w) => (
                  <li key={w}>{w}</li>
                ))}
              </ul>
            </>
          )}
          {checked.exists && (
            <fieldset>
              <legend>{t.conflictTitle}</legend>
              <label class="check">
                <input type="radio" name="mode" checked={mode === 'replace'} onChange={() => setMode('replace')} />
                <span>{t.replace}</span>
              </label>
              <label class="check">
                <input type="radio" name="mode" checked={mode === 'copy'} onChange={() => setMode('copy')} />
                <span>{t.asCopy}</span>
              </label>
            </fieldset>
          )}
          <button type="button" class="button" onClick={() => void confirm()}>
            {t.confirm}
          </button>
        </div>
      )}
      <p role="status">{message}</p>
    </section>
  );
}
