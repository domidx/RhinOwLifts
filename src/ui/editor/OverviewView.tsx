import { useState } from 'preact/hooks';
import { settingsService } from '../../services';
import { useSettings } from '../../services/settingsService';
import { strings } from '../../config/strings';
import { adjustWeights, cloneWeek, moveItem, newWeek, removeAt, trainingDayCount } from '../../domain/planEdit';
import type { Adjustment } from '../../domain/planEdit';
import type { Week } from '../../domain/types';
import { Dialog, IconButton, ReorderButtons, Tag } from '../components';
import { NumberField, NumberInput, RangeField, Select, TextField } from '../fields';
import { editHref } from '../route';
import type { Ctx } from './common';

const t = strings.editor;

function AdjustDialog({ onApply, onClose }: { onApply: (a: Adjustment) => void; onClose: () => void }) {
  const [mode, setMode] = useState<Adjustment['mode']>('kg');
  const [amount, setAmount] = useState(2.5);
  const [step, setStep] = useState(useSettings(settingsService).weightStepKg);
  const valid = Number.isFinite(amount) && Number.isFinite(step) && step > 0;
  return (
    <Dialog title={t.adjustTitle} onClose={onClose}>
      <div class="fields">
        <Select
          label={t.adjustMode}
          value={mode}
          options={[
            { value: 'kg', label: t.adjustKg },
            { value: 'percent', label: t.adjustPercent },
          ]}
          onChange={setMode}
        />
        <div class="field">
          <span class="lbl">{t.adjustAmount}</span>
          <NumberInput label={t.adjustAmount} value={amount} onChange={setAmount} />
        </div>
        <div class="field">
          <span class="lbl">{t.adjustStep}</span>
          <NumberInput label={t.adjustStep} value={step} onChange={setStep} />
        </div>
      </div>
      <div class="row end">
        <button type="button" class="button secondary" onClick={onClose}>
          {strings.common.cancel}
        </button>
        <button type="button" class="button" disabled={!valid} onClick={() => onApply({ mode, amount, step })}>
          {strings.common.apply}
        </button>
      </div>
    </Dialog>
  );
}

export function OverviewView({ plan, update, logCount }: Ctx & { logCount: number }) {
  const [adjusting, setAdjusting] = useState<number>();
  const duplicateAt = (i: number, adjust?: Adjustment) =>
    update((p) => {
      const source = p.weeks[i] as Week;
      const copy = cloneWeek(source);
      const weeks = [...p.weeks];
      weeks.splice(i + 1, 0, adjust ? adjustWeights(copy, adjust) : copy);
      return { ...p, weeks };
    });

  return (
    <>
      {logCount > 0 && <p class="notice">{t.logsNotice(logCount)}</p>}
      <section class="card">
        <h2>{t.planSettings}</h2>
        <div class="fields">
          <TextField label={t.name} value={plan.name} onInput={(name) => update((p) => ({ ...p, name }))} />
          <TextField
            label={t.description}
            multiline
            value={plan.description ?? ''}
            onInput={(description) => update(({ description: _d, ...p }) => (description ? { ...p, description } : p))}
          />
          <NumberField
            label={t.weekLength}
            hint={t.weekLengthHint}
            integer
            value={plan.weekLengthDays ?? 7}
            onChange={(weekLengthDays) => update((p) => ({ ...p, weekLengthDays }))}
          />
          <RangeField
            label={t.defaultRest}
            value={plan.defaults?.restSec}
            allowNone
            defaultValue={90}
            onChange={(restSec) =>
              update(({ defaults: _d, ...p }) => (restSec === undefined ? p : { ...p, defaults: { restSec } }))
            }
          />
        </div>
        <a class="button secondary" href={editHref(plan.id, 'library')}>
          {t.exerciseLibrary}
        </a>
      </section>
      <h2>{t.weeks}</h2>
      <ol class="list">
        {plan.weeks.map((week, i) => (
          <li key={week.id} class="card row between">
            <a class="grow item-link" href={editHref(plan.id, 'w', week.id)}>
              <strong>{week.label}</strong>
              <span class="muted">
                {strings.plansUi.weekDays(trainingDayCount(week))}
                {week.kind && week.kind !== 'normal' && <> <Tag tone={week.kind}>{strings.common.kinds[week.kind]}</Tag></>}
              </span>
            </a>
            <div class="row tight wrap">
              <ReorderButtons drag index={i} total={plan.weeks.length} onMove={(to) => update((p) => ({ ...p, weeks: moveItem(p.weeks, i, to) }))} />
              <IconButton label={`${strings.common.duplicate} ${week.label}`} onClick={() => duplicateAt(i)}>
                ⧉
              </IconButton>
              <IconButton label={`${t.duplicateAdjusted}: ${week.label}`} onClick={() => setAdjusting(i)}>
                ±
              </IconButton>
              <IconButton label={`${strings.common.remove} ${week.label}`} danger onClick={() => update((p) => ({ ...p, weeks: removeAt(p.weeks, i) }), { undo: true })}>
                ✕
              </IconButton>
            </div>
          </li>
        ))}
      </ol>
      <button type="button" class="button" onClick={() => update((p) => ({ ...p, weeks: [...p.weeks, newWeek(p.weeks.length + 1)] }))}>
        {t.addWeek}
      </button>
      {adjusting !== undefined && (
        <AdjustDialog
          onClose={() => setAdjusting(undefined)}
          onApply={(a) => {
            duplicateAt(adjusting, a);
            setAdjusting(undefined);
          }}
        />
      )}
    </>
  );
}
