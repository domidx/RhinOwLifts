import { strings } from '../../config/strings';
import { formatSetGroup } from '../../domain/format';
import { compact } from '../../domain/planEdit';
import type { Exercise, SetGroup, SetType } from '../../domain/types';
import { IconButton, ReorderButtons, Tag } from '../components';
import { Check, RangeField, RepsField, Select, TextField } from '../fields';

const t = strings.editor;
const TYPES: { value: SetType; label: string }[] = [
  { value: 'warmup', label: strings.common.setTypes.warmup },
  { value: 'work', label: strings.common.setTypes.work },
  { value: 'attempt', label: strings.common.setTypes.attempt },
];

export function SetGroupEditor(p: {
  group: SetGroup;
  exercise?: Exercise;
  index: number;
  total: number;
  onChange: (group: SetGroup) => void;
  onMove: (to: number) => void;
  onDuplicate: () => void;
  onRemove: () => void;
}) {
  const g = p.group;
  const patch = (changes: Partial<SetGroup>) => p.onChange(compact({ ...g, ...changes }));
  return (
    <section class="card" aria-label={t.setGroup(p.index + 1)}>
      <div class="row between">
        <h3>{t.setGroup(p.index + 1)}</h3>
        <div class="row tight">
          <ReorderButtons index={p.index} total={p.total} onMove={p.onMove} />
          <IconButton label={`${strings.common.duplicate} ${t.setGroup(p.index + 1)}`} onClick={p.onDuplicate}>
            ⧉
          </IconButton>
          <IconButton
            label={`${strings.common.remove} ${t.setGroup(p.index + 1)}`}
            danger
            disabled={p.total <= 1}
            onClick={p.onRemove}
          >
            ✕
          </IconButton>
        </div>
      </div>
      <p class="preview" aria-live="polite">
        <span class="muted">{t.preview}: </span>
        <strong>{formatSetGroup(g, p.exercise)}</strong>
        {g.type && g.type !== 'work' && <Tag tone="warm">{strings.common.setTypes[g.type]}</Tag>}
        {g.optional && <Tag>{strings.common.optional}</Tag>}
      </p>
      <div class="fields">
        <Select label={t.type} value={g.type ?? 'work'} options={TYPES} onChange={(type) => patch({ type })} />
        <RangeField
          label={t.count}
          value={g.count ?? 1}
          integer
          hint={t.countHint}
          onChange={(count) => patch({ count })}
        />
        <RepsField value={g.reps} parts={p.exercise?.parts} onChange={(reps) => patch({ reps })} />
        <RangeField
          label={t.weight}
          value={g.weightKg}
          allowNone
          defaultValue={60}
          onChange={(weightKg) => patch({ weightKg })}
        />
        <RangeField
          label={t.rest}
          value={g.restSec}
          allowNone
          defaultValue={90}
          onChange={(restSec) => patch({ restSec })}
        />
        <Check label={t.optionalSet} checked={g.optional ?? false} onChange={(optional) => patch({ optional: optional || undefined })} />
        <TextField label={t.note} value={g.note ?? ''} onInput={(note) => patch({ note })} />
      </div>
    </section>
  );
}
