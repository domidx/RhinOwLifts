import { useCallback, useEffect, useRef, useState } from 'preact/hooks';
import { strings } from '../../config/strings';
import { beepOffsets } from '../../domain/beeps';
import { formatReps } from '../../domain/format';
import { exerciseKey } from '../../domain/names';
import { hasKey } from '../../domain/planEdit';
import { formatCountdown, formatElapsed, restPhase } from '../../domain/rest';
import * as r from '../../domain/runner';
import { replacedBy } from '../../domain/schedule';
import { lastWeights } from '../../domain/summary';
import type { Session, SetResult, TrainingLog } from '../../domain/types';
import { logService, settingsService } from '../../services';
import { RestPlayer } from '../../services/audio';
import { notifier } from '../../services/notify';
import { useSettings } from '../../services/settingsService';
import { keepAwake } from '../../services/wakeLock';
import { Check, Select } from '../fields';
import { ConfirmDialog, Dialog, NotFound } from '../components';
import { useLoad } from '../hooks';
import { summaryHref } from '../route';
import { PlateGuide } from './PlateGuide';
import { SetFields } from './SetFields';

const t = strings.session;
const UNDO_MS = 5000;
/** Longer after a skip or a removal, which are usually noticed less quickly. */
const UNDO_REMOVAL_MS = 8000;
const clock = (): r.Clock => ({ nowMs: Date.now(), nowIso: new Date().toISOString() });
const letter = (i: number) => String.fromCharCode(65 + (i % 26));

export function Runner({ sessionId }: { sessionId: string }) {
  const load = useCallback(async () => {
    const found = await logService.findSession(sessionId);
    if (!found) return undefined;
    const logs = await logService.list();
    return { ...found, last: lastWeights(logs, sessionId) };
  }, [sessionId]);
  const { data, failed, loaded } = useLoad(load);
  if (failed) return <p role="alert">{strings.status.storageError}</p>;
  if (data === undefined) return loaded ? <NotFound message={t.notFound} /> : null;
  const { log, session, last } = data;
  if (session.status !== 'in-progress')
    return (
      <section class="card">
        <p>{t.notRunning}</p>
        <a class="button" href="#/today">
          {t.toToday}
        </a>
      </section>
    );
  return <Workout key={session.id} log={log} initial={session} last={last} />;
}

type Editing = { entryIndex: number; setIndex: number };

function Workout({ log, initial, last }: { log: TrainingLog; initial: Session; last: r.LastWeights }) {
  const settings = useSettings(settingsService);
  const settingsRef = useRef(settings);
  settingsRef.current = settings;
  const playerRef = useRef<RestPlayer>();
  playerRef.current ??= new RestPlayer(() => settingsRef.current);
  const player = playerRef.current;

  const [session, setSession] = useState(() => r.normalize(initial));
  const sessionRef = useRef(session);
  const chain = useRef<Promise<unknown>>(Promise.resolve());
  const [saveError, setSaveError] = useState(false);
  const [now, setNow] = useState(Date.now());
  const [editing, setEditing] = useState<Editing>();
  const [applyAll, setApplyAll] = useState(true);
  const [confirmDiscard, setConfirmDiscard] = useState(false);
  const [undo, setUndo] = useState<{ prev: Session; label: string }>();
  const undoTimer = useRef<number>();

  /** Every change is shown at once and written one after another, so a reload loses at most the last tap. */
  const commit = (next: Session) => {
    sessionRef.current = next;
    setSession(next);
    chain.current = chain.current
      .then(() => logService.saveSession(log.id, next))
      .then(
        () => setSaveError(false),
        () => setSaveError(true),
      );
  };
  const flush = () => chain.current;

  const weights = r.weightsInSession(session, last);
  const rest = session.runner;
  const restStartedAt = rest?.restStartedAt;
  const restMin = rest?.restMinSec ?? 0;
  const restMax = rest?.restMaxSec ?? 0;

  const startPlayer = () => {
    const run = sessionRef.current.runner;
    if (run?.restStartedAt === undefined) return;
    const elapsed = (Date.now() - run.restStartedAt) / 1000;
    player.start(beepOffsets(run.restMinSec ?? 0, run.restMaxSec ?? 0), elapsed);
  };

  // (Re)start the rest sound whenever a rest starts, is undone, or the app resumes after a reload.
  useEffect(() => {
    if (restStartedAt === undefined) player.cancel();
    else startPlayer();
  }, [restStartedAt, restMin, restMax]);
  useEffect(() => {
    const onVisible = () => {
      if (document.visibilityState === 'visible') {
        notifier.cancel();
        setNow(Date.now());
        startPlayer();
      } else {
        // PWA-7: while the app is in the background, tell the person when the rest is over.
        const run = sessionRef.current.runner;
        if (settingsRef.current.restNotifications && run?.restStartedAt !== undefined) {
          const endSec = (run.restMinSec ?? 0) > 0 ? (run.restMinSec ?? 0) : (run.restMaxSec ?? 0);
          notifier.scheduleAt(run.restStartedAt + endSec * 1000);
        }
      }
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      document.removeEventListener('visibilitychange', onVisible);
      player.cancel();
      notifier.cancel();
      window.clearTimeout(undoTimer.current);
    };
  }, []);
  useEffect(() => {
    if (settings.keepScreenAwake) return keepAwake();
  }, [settings.keepScreenAwake]);
  useEffect(() => {
    const id = window.setInterval(() => {
      setNow(Date.now());
      player.tick();
    }, 250);
    return () => window.clearInterval(id);
  }, []);

  const clearUndo = () => {
    window.clearTimeout(undoTimer.current);
    setUndo(undefined);
  };
  const showUndo = (prev: Session, label: string, ms = UNDO_MS) => {
    window.clearTimeout(undoTimer.current);
    setUndo({ prev, label });
    undoTimer.current = window.setTimeout(() => setUndo(undefined), ms);
  };
  const goSummary = () => void flush().then(() => (window.location.hash = summaryHref(session.id)));

  const cur = r.current(session);
  const entry = session.entries[r.position(session).entryIndex];
  const entryIndex = r.position(session).entryIndex;
  const exercise = entry && hasKey(log.plan.exercises, entry.exerciseId) ? log.plan.exercises[entry.exerciseId] : undefined;
  const lastSet = r.isLastSet(session);

  const press = (outcome?: 'made' | 'missed') => {
    player.unlock(); // inside the tap, so that the browser allows sound
    if (!cur) return goSummary();
    const prev = session;
    commit(r.completeSet(session, { clock: clock(), settings, last, outcome }));
    if (lastSet) goSummary();
    else showUndo(prev, t.setDone(cur.setIndex + 1));
  };
  const doUndo = () => {
    if (!undo) return;
    commit({ ...undo.prev, updatedAt: new Date().toISOString() });
    clearUndo();
  };
  // Undo puts back the whole earlier state, so it is withdrawn once anything else changes.
  const edit = (fn: (s: Session) => Session) => {
    clearUndo();
    commit(fn(session));
  };
  const removal = (fn: (s: Session) => Session, label: string) => {
    commit(fn(session));
    showUndo(session, label, UNDO_REMOVAL_MS);
  };

  const elapsedSec = restStartedAt === undefined ? 0 : (now - restStartedAt) / 1000;
  const phase = restStartedAt === undefined ? undefined : restPhase(elapsedSec, { min: restMin, max: restMax });
  const startedMs = session.startedAt ? Date.parse(session.startedAt) : now;
  const isAttempt = cur ? session.entries[cur.entryIndex]?.sets[cur.setIndex]?.type === 'attempt' : false;

  const editSet = editing && session.entries[editing.entryIndex]?.sets[editing.setIndex];
  const editEntry = editing && session.entries[editing.entryIndex];

  return (
    <div class="runner">
      <header class="runner-head">
        <div>
          <h2>
            {session.weekLabel} · {session.dayLabel}
          </h2>
          <p class="muted">
            {t.exerciseOf(entryIndex + 1, session.entries.length)} · {t.elapsed} {formatElapsed((now - startedMs) / 1000)}
          </p>
        </div>
      </header>
      {saveError && (
        <p role="alert" class="status warn">
          {t.saveFailed}
        </p>
      )}

      <nav class="jump" aria-label={t.jumpTo}>
        {session.entries.map((e, i) => {
          const pending = e.sets.some((s) => r.isPending(e, s));
          return (
            <button
              key={i}
              type="button"
              class={`jump-btn${i === entryIndex ? ' on' : ''}${pending ? '' : ' finished'}`}
              aria-label={`${letter(i)}. ${e.name}${e.skipped ? `, ${t.stateSkipped}` : pending ? '' : `, ${t.stateDone}`}`}
              aria-current={i === entryIndex ? 'step' : undefined}
              onClick={() => edit((s) => r.jumpToEntry(s, i))}
            >
              {letter(i)}
            </button>
          );
        })}
      </nav>

      {entry && (
        <section class="card" aria-labelledby="ex-name">
          <h3 id="ex-name">
            {letter(entryIndex)}. {entry.name}
          </h3>
          {exercise?.perSide && <p class="tag">{t.eachSide}</p>}
          {exercise?.description && (
            <details>
              <summary>{t.showDescription}</summary>
              <p>{exercise.description}</p>
            </details>
          )}
          {entry.note && <p class="muted">{entry.note}</p>}
          {entry.skipped && <p class="status">{t.skipped}</p>}
          {cur?.entryIndex === entryIndex && (
            <PlateGuide
              name={entry.name}
              weightKg={r.effective(entry.sets[cur.setIndex] as SetResult, entry.name, weights).weightKg}
              previousKg={entry.sets.slice(0, cur.setIndex).findLast((s) => s.done)?.weightKg}
              settings={settings}
            />
          )}
          <ol class="sets">
            {entry.sets.map((set, k) => {
              const isCur = cur?.entryIndex === entryIndex && cur.setIndex === k;
              const eff = r.effective(set, entry.name, weights);
              const state = set.done ? t.stateDone : set.skipped ? t.stateSkipped : t.statePending;
              return (
                <li key={k} class={`set${isCur ? ' current' : ''}${set.done ? ' done' : ''}`}>
                  <button
                    type="button"
                    class="set-row"
                    aria-label={`${t.editSet(k + 1)}: ${formatReps(eff.reps)}${eff.weightKg === undefined ? '' : ` @ ${eff.weightKg} kg`}, ${state}`}
                    aria-current={isCur ? 'true' : undefined}
                    onClick={() => setEditing({ entryIndex, setIndex: k })}
                  >
                    <span class="num-col">{k + 1}</span>
                    <span class="grow">
                      {formatReps(eff.reps)}
                      {eff.weightKg !== undefined && ` @ ${eff.weightKg} kg`}
                      <small class="muted">{badges(set).join(' · ')}</small>
                    </span>
                    <span class="state">{set.done ? (set.outcome === 'missed' ? t.missedBadge : '✓') : set.skipped ? t.stateSkipped : isCur ? '▶' : ''}</span>
                  </button>
                </li>
              );
            })}
          </ol>
          {cur?.entryIndex === entryIndex && (
            <SetFields
              key={`${entryIndex}:${cur.setIndex}`}
              value={r.effective(entry.sets[cur.setIndex] as SetResult, entry.name, weights)}
              parts={exercise?.parts}
              stepKg={settings.weightStepKg}
              lastHint={lastHint(entry.sets[cur.setIndex] as SetResult, entry.name, last)}
              onChange={(patch) => edit((s) => r.editSet(s, cur, patch, false, clock()))}
            />
          )}
          {cur?.entryIndex === entryIndex && (
            <PlateGuide
              brief
              name={entry.name}
              weightKg={r.effective(entry.sets[cur.setIndex] as SetResult, entry.name, weights).weightKg}
              previousKg={entry.sets.slice(0, cur.setIndex).findLast((s) => s.done)?.weightKg}
              settings={settings}
            />
          )}
          <div class="row wrap actions">
            <button type="button" class="button secondary" onClick={() => edit((s) => r.addSet(s, entryIndex, clock()))}>
              {t.addSet}
            </button>
            <button
              type="button"
              class="button secondary"
              onClick={() =>
                entry.skipped
                  ? edit((s) => r.unskipEntry(s, entryIndex, clock()))
                  : removal((s) => r.skipEntry(s, entryIndex, clock()), t.exerciseSkipped)
              }
            >
              {entry.skipped ? t.unskipExercise : t.skipExercise}
            </button>
          </div>
        </section>
      )}

      <div class="row wrap">
        <button type="button" class="button secondary" onClick={goSummary}>
          {t.endWorkout}
        </button>
        <button type="button" class="button danger" onClick={() => setConfirmDiscard(true)}>
          {t.cancel}
        </button>
      </div>

      <div class="runner-bar">
        {undo && (
          <div class="toast" role="status">
            <span>{undo.label}</span>
            <button type="button" class="link" onClick={doUndo}>
              {t.undo}
            </button>
          </div>
        )}
        <div class={`countdown ${phase ?? 'none'}`} role="timer" aria-live="off">
          {phase === undefined ? (
            <span>{t.noRest}</span>
          ) : (
            <>
              <strong class="time">{formatCountdown(restMax - elapsedSec)}</strong>
              <span class="phase">
                {phase === 'waiting' ? `${t.waiting} · ${formatCountdown(restMin - elapsedSec)}` : phase === 'ready' ? t.ready : t.over}
              </span>
            </>
          )}
        </div>
        {settings.sound && restStartedAt !== undefined && player.blocked && (
          <button type="button" class="link" onClick={() => void player.unlock().then(startPlayer)}>
            {t.soundBlocked}
          </button>
        )}
        {isAttempt && cur ? (
          <div class="row">
            <button type="button" class="button primary grow" onClick={() => press('made')}>
              {t.made}
            </button>
            <button type="button" class="button secondary grow" onClick={() => press('missed')}>
              {t.missed}
            </button>
          </div>
        ) : (
          <button type="button" class="button primary big" onClick={() => press()}>
            {!cur || lastSet ? t.finish : phase === 'waiting' || phase === 'ready' ? t.resting : t.startRest}
          </button>
        )}
      </div>

      {editing && editSet && editEntry && (
        <Dialog
          title={t.editSet(editing.setIndex + 1)}
          onClose={() => {
            setEditing(undefined);
            setApplyAll(true);
          }}
        >
          <p class="muted">{editEntry.name}</p>
          <SetFields
            value={r.effective(editSet, editEntry.name, weights)}
            parts={hasKey(log.plan.exercises, editEntry.exerciseId) ? log.plan.exercises[editEntry.exerciseId]?.parts : undefined}
            stepKg={settings.weightStepKg}
            lastHint={lastHint(editSet, editEntry.name, last)}
            onChange={(patch) => edit((s) => r.editSet(s, editing, patch, applyAll, clock()))}
          />
          <PlateGuide name={editEntry.name} weightKg={r.effective(editSet, editEntry.name, weights).weightKg} settings={settings} />
          {!editSet.done && (
            <Check
              label={t.applyToRemaining}
              checked={applyAll}
              onChange={(v) => {
                setApplyAll(v);
                if (v) {
                  const eff = r.effective(editSet, editEntry.name, weights);
                  edit((s) => r.editSet(s, editing, { weightKg: eff.weightKg }, true, clock()));
                }
              }}
            />
          )}
          {settings.rpeEntry && (
            <Select
              label={t.rpe}
              value={editSet.rpe === undefined ? '' : String(editSet.rpe)}
              options={[{ value: '', label: '–' }, ...Array.from({ length: 10 }, (_, i) => ({ value: String(i + 1), label: String(i + 1) }))]}
              onChange={(v) => edit((s) => r.setRpe(s, editing, v === '' ? undefined : Number(v), clock()))}
            />
          )}
          <div class="row wrap">
            <button type="button" class="button secondary" onClick={() => edit((s) => r.toggleDone(s, editing, clock(), last))}>
              {editSet.done ? t.statePending : t.markDone}
            </button>
            {editSet.optional && !editSet.done && (
              <button
                type="button"
                class="button secondary"
                onClick={() => {
                  if (editSet.skipped) return edit((s) => r.unskipSet(s, editing, clock()));
                  removal((s) => r.skipSet(s, editing, clock()), t.setSkipped);
                  setEditing(undefined);
                }}
              >
                {editSet.skipped ? t.optional : t.skipSet}
              </button>
            )}
            {r.isPending(editEntry, editSet) && !(cur?.entryIndex === editing.entryIndex && cur.setIndex === editing.setIndex) && (
              <button type="button" class="button secondary" onClick={() => { edit((s) => r.makeCurrent(s, editing)); setEditing(undefined); }}>
                {t.makeCurrent}
              </button>
            )}
            {!editSet.done && (
              <button
                type="button"
                class="button danger"
                onClick={() => {
                  removal((s) => r.removeSet(s, editing, clock()), t.setRemoved);
                  setEditing(undefined);
                }}
              >
                {t.removeSet}
              </button>
            )}
          </div>
          <div class="row end">
            <button type="button" class="button" onClick={() => setEditing(undefined)}>
              {t.close}
            </button>
          </div>
        </Dialog>
      )}

      {confirmDiscard && (
        <ConfirmDialog
          title={t.discardTitle}
          message={replacedBy(log, session.id) ? t.discardRedoMessage : t.discardMessage}
          confirmLabel={t.cancel}
          onCancel={() => setConfirmDiscard(false)}
          onConfirm={() => {
            player.cancel();
            void flush()
              .then(() => logService.discardSession(log.id, session.id))
              .then(() => (window.location.hash = '#/today'));
          }}
        />
      )}
    </div>
  );
}

function badges(set: SetResult): string[] {
  const out: string[] = [];
  if (set.type === 'warmup') out.push(t.warmup);
  if (set.type === 'attempt') out.push(set.outcome === 'made' ? `${t.attempt}: ${t.madeBadge}` : set.outcome === 'missed' ? `${t.attempt}: ${t.missedBadge}` : t.attempt);
  if (set.optional) out.push(t.optional);
  if (set.extra) out.push(t.extra);
  return out;
}

function lastHint(set: SetResult, name: string, last: r.LastWeights): string | undefined {
  if (set.weightKg !== undefined || r.defaultWeight(set.planned) !== undefined) return undefined;
  const kg = last.get(exerciseKey(name));
  return kg === undefined ? undefined : t.lastWeight(String(kg));
}
