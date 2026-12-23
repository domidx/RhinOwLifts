import { useCallback, useRef, useState } from 'preact/hooks';
import { strings } from '../../config/strings';
import { formatDateYear, isDateString } from '../../domain/dates';
import { hasKey } from '../../domain/planEdit';
import { formatElapsed } from '../../domain/rest';
import { personalBestSets, setId } from '../../domain/history';
import { exerciseKey } from '../../domain/names';
import * as r from '../../domain/runner';
import { totals } from '../../domain/summary';
import type { Session } from '../../domain/types';
import { logService, settingsService } from '../../services';
import { useSettings } from '../../services/settingsService';
import { finishAsPlanned } from '../../domain/session';
import { ActionBar } from '../ActionBar';
import { ConfirmDialog, Crumbs, Dialog, Tag, NotFound } from '../components';
import { DateInput, MarkDoneDialog } from '../MarkDone';
import { Check, Select, TextField } from '../fields';
import { useLoad } from '../hooks';
import { exerciseHref, logDayHref, logHref, sessionHref } from '../route';
import { SetFields } from '../runner/SetFields';
import { actualText, mmss, plannedText } from '../setText';

const t = strings.sessionDetail;
const clock = (): r.Clock => ({ nowMs: Date.now(), nowIso: new Date().toISOString() });

export function SessionDetail({ sessionId }: { sessionId: string }) {
  const load = useCallback(async () => {
    const found = await logService.findSession(sessionId);
    return found && { ...found, pbs: personalBestSets(await logService.list()) };
  }, [sessionId]);
  const { data, failed, loaded } = useLoad(load);
  if (failed) return <p role="alert">{strings.status.storageError}</p>;
  if (data === undefined) return loaded ? <NotFound message={t.notFound} /> : null;
  return <Detail key={sessionId} log={data.log} initial={data.session} pbs={data.pbs} />;
}

function Detail(p: { log: import('../../domain/types').TrainingLog; initial: Session; pbs: Set<string> }) {
  const { log } = p;
  const settings = useSettings(settingsService);
  const [session, setSession] = useState(p.initial);
  const chain = useRef<Promise<unknown>>(Promise.resolve());
  const [error, setError] = useState(false);
  const [editing, setEditing] = useState<{ entryIndex: number; setIndex: number }>();
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [note, setNote] = useState<string>();
  const [markDone, setMarkDone] = useState(false);

  const commit = (next: Session) => {
    setSession(next);
    chain.current = chain.current
      .then(() => logService.saveSession(log.id, next))
      .then(
        () => setError(false),
        () => setError(true),
      );
  };
  const edit = (fn: (s: Session) => Session) => commit(fn(session));

  const open = session.status === 'in-progress';
  const sum = totals(session, log.plan);
  const noteValue = note ?? session.note ?? '';
  const editSet = editing && session.entries[editing.entryIndex]?.sets[editing.setIndex];
  const editEntry = editing && session.entries[editing.entryIndex];

  return (
    <>
      <Crumbs
        items={[
          { label: strings.tabs.history, href: '#/history' },
          { label: log.name, href: logHref(log.id) },
          { label: session.dayLabel ?? t.sets },
        ]}
      />
      <section class={`card${session.status === 'superseded' ? ' dim' : ''}`}>
        <div class="row between wrap">
          <h2>{[session.weekLabel, session.dayLabel].filter(Boolean).join(' · ')}</h2>
          {session.status === 'skipped' && <Tag>{strings.history.skippedTag}</Tag>}
          {session.status === 'superseded' && <Tag>{strings.history.replacedTag}</Tag>}
          {open && <Tag>{strings.history.inProgressTag}</Tag>}
        </div>
        {session.status === 'superseded' ? (
          <p class="muted">{formatDateYear(session.date)}</p>
        ) : (
          <DateInput
            id="session-date"
            label={strings.markDone.changeDate}
            value={session.date}
            onInput={(date) => {
              if (isDateString(date) && date !== session.date) commit({ ...session, date, updatedAt: new Date().toISOString() });
            }}
          />
        )}
        {session.status === 'superseded' && <p>{t.replaced}</p>}
        {session.status === 'skipped' && <p>{t.skipped}</p>}
        {open && (
          <>
            <p>{t.inProgress}</p>
            <div class="row wrap">
              <a class="button" href={sessionHref(session.id)}>
                {t.resume}
              </a>
              <button type="button" class="button secondary" onClick={() => setMarkDone(true)}>
                {strings.markDone.button}
              </button>
            </div>
            {markDone && (
              <MarkDoneDialog
                defaultDate={session.date}
                onCancel={() => setMarkDone(false)}
                onConfirm={(date) => {
                  setMarkDone(false);
                  commit({ ...finishAsPlanned(session), date });
                }}
              />
            )}
          </>
        )}
        {session.status !== 'skipped' && !open && (
          <dl class="stats">
            <div>
              <dt>{t.sets}</dt>
              <dd>{strings.history.sessionRow(sum.setsDone, sum.setsPlanned)}</dd>
            </div>
            <div>
              <dt>{t.volume}</dt>
              <dd>{strings.summary.kg(sum.volumeKg)}</dd>
            </div>
            {sum.durationSec !== undefined && (
              <div>
                <dt>{t.duration}</dt>
                <dd>{formatElapsed(sum.durationSec)}</dd>
              </div>
            )}
            {session.sessionRpe !== undefined && (
              <div>
                <dt>{t.effort}</dt>
                <dd>{session.sessionRpe}</dd>
              </div>
            )}
          </dl>
        )}
        {!open && (
          <>
            <TextField label={t.note} value={noteValue} multiline onInput={setNote} />
            <ActionBar
              actions={[
                {
                  key: 'save',
                  label: t.saveNote,
                  disabled: noteValue.trim() === (session.note ?? ''),
                  onClick: () => {
                    const { note: _old, ...rest } = session;
                    commit({ ...rest, ...(noteValue.trim() ? { note: noteValue.trim() } : {}), updatedAt: new Date().toISOString() });
                    setNote(undefined);
                  },
                },
                { key: 'delete', label: t.delete, tone: 'danger', onClick: () => setConfirmDelete(true) },
              ]}
            />
          </>
        )}
        {error && <p role="alert">{t.saveFailed}</p>}
        <p class="actions">
          <a href={logDayHref(log.id, session.dayId)}>{t.viewDay}</a>
        </p>
      </section>

      {session.entries.map((entry, entryIndex) => {
        const exercise = hasKey(log.plan.exercises, entry.exerciseId) ? log.plan.exercises[entry.exerciseId] : undefined;
        return (
          <section key={entryIndex} class={`card${session.status === 'superseded' ? ' dim' : ''}`} aria-label={entry.name}>
            <div class="row between wrap">
              <h3>
                <a href={exerciseHref(exerciseKey(entry.name))}>{entry.name}</a>
              </h3>
              {exercise?.perSide && <Tag>{strings.common.eachSide}</Tag>}
            </div>
            {entry.skipped && <p class="status">{t.skippedExercise}</p>}
            {entry.note && <p class="muted">{entry.note}</p>}
            <ol class="sets">
              {entry.sets.map((set, k) => {
                const prev = entry.sets[k - 1];
                return (
                  <li key={k} class="set">
                    <div class="set-row static">
                      <span class="num-col">{k + 1}</span>
                      <span class="grow">
                        <span class="muted">
                          {t.plan}: {plannedText(set) || '–'}
                        </span>
                        <br />
                        {set.done ? (
                          <strong>
                            {t.actual}: {actualText(set) || '✓'}
                          </strong>
                        ) : (
                          <span>{set.skipped ? t.skipped_set : t.notDone}</span>
                        )}
                        <small class="muted">
                          {[
                            set.type === 'warmup' ? strings.session.warmup : undefined,
                            set.type === 'attempt' ? `${strings.session.attempt}${set.outcome ? `: ${set.outcome === 'made' ? strings.session.madeBadge : strings.session.missedBadge}` : ''}` : undefined,
                            set.optional ? strings.session.optional : undefined,
                            set.extra ? strings.session.extra : undefined,
                            set.intervalSec !== undefined && prev?.done ? t.interval(mmss(set.intervalSec)) : undefined,
                            set.rpe !== undefined ? `RPE ${set.rpe}` : undefined,
                          ]
                            .filter(Boolean)
                            .join(' · ')}
                        </small>
                      </span>
                      {p.pbs.has(setId(session.id, entryIndex, k)) && <Tag tone="warm">{t.pb}</Tag>}
                      {!open && (
                        <button
                          type="button"
                          class="button secondary"
                          aria-label={t.editSet(k + 1, entry.name)}
                          onClick={() => setEditing({ entryIndex, setIndex: k })}
                        >
                          {t.edit}
                        </button>
                      )}
                    </div>
                  </li>
                );
              })}
            </ol>
          </section>
        );
      })}

      {editing && editSet && editEntry && (
        <Dialog title={t.editSet(editing.setIndex + 1, editEntry.name)} onClose={() => setEditing(undefined)}>
          <SetFields
            value={r.effective(editSet, editEntry.name)}
            parts={hasKey(log.plan.exercises, editEntry.exerciseId) ? log.plan.exercises[editEntry.exerciseId]?.parts : undefined}
            stepKg={settings.weightStepKg}
            onChange={(patch) => edit((s) => r.editSet(s, editing, patch, false, clock()))}
          />
          <Check label={t.done} checked={editSet.done} onChange={() => edit((s) => r.toggleDone(s, editing, clock()))} />
          <Select
            label={t.effort}
            value={editSet.rpe === undefined ? '' : String(editSet.rpe)}
            options={[{ value: '', label: '–' }, ...Array.from({ length: 10 }, (_, i) => ({ value: String(i + 1), label: String(i + 1) }))]}
            onChange={(v) => edit((s) => r.setRpe(s, editing, v === '' ? undefined : Number(v), clock()))}
          />
          <div class="row end">
            <button type="button" class="button" onClick={() => setEditing(undefined)}>
              {strings.session.close}
            </button>
          </div>
        </Dialog>
      )}
      {confirmDelete && (
        <ConfirmDialog
          title={t.deleteTitle}
          message={t.deleteMessage}
          confirmLabel={t.delete}
          onCancel={() => setConfirmDelete(false)}
          onConfirm={() =>
            void chain.current
              .then(() => logService.removeSession(log.id, session.id))
              .then(() => (window.location.hash = '#/history'))
          }
        />
      )}
    </>
  );
}
