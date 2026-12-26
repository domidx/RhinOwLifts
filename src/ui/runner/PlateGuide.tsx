import { strings } from '../../config/strings';
import { exerciseKey } from '../../domain/names';
import { changePlates, loadBar } from '../../domain/plates';
import type { Settings } from '../../domain/types';
import { settingsService } from '../../services';

const t = strings.plates;
const list = (plates: number[]) => plates.join(' + ');
const heightOf = (kg: number) => (kg >= 15 ? 76 : kg >= 10 ? 66 : kg >= 5 ? 52 : kg >= 2 ? 44 : 36);

/** What to load on each end of the bar for this weight, and what to change from the last set. */
export function PlateGuide(p: {
  name: string;
  weightKg: number | undefined;
  previousKg?: number;
  settings: Settings;
  /** One line of text, to keep the plates in sight beside the weight controls. */
  brief?: boolean;
}) {
  const { settings, weightKg } = p;
  const key = exerciseKey(p.name);
  if (!settings.showPlates || weightKg === undefined) return null;

  if (p.brief && settings.noBarExercises.includes(key)) return null;
  if (settings.noBarExercises.includes(key))
    return (
      <p class="plates-off">
        <button
          type="button"
          class="link"
          onClick={() => void settingsService.update({ noBarExercises: settings.noBarExercises.filter((k) => k !== key) })}
        >
          {t.show}
        </button>
      </p>
    );

  const loading = loadBar(weightKg, settings);
  const before = p.previousKg === undefined ? undefined : loadBar(p.previousKg, settings);
  const change = loading && before ? changePlates(before.perSide, loading.perSide) : undefined;
  const parts = change
    ? [...(change.off.length ? [t.off(list(change.off))] : []), ...(change.on.length ? [t.on(list(change.on))] : [])]
    : [];
  if (p.brief)
    return loading?.perSide.length ? (
      <p class="plates-line">
        {t.perSide}: <strong>{list(loading.perSide)}</strong>
        {parts.length > 0 && <span class="muted"> ({parts.join(', ')})</span>}
        {loading.shortKg > 0 && <span class="short"> {t.short(String(loading.totalKg), String(loading.shortKg))}</span>}
      </p>
    ) : null;
  return (
    <div class="plates" role="group" aria-label={t.title}>
      {!loading ? (
        <p>{t.belowBar(String(settings.barKg + 2 * settings.collarKg))}</p>
      ) : (
        <>
          <p>
            {loading.perSide.length ? (
              <>
                {t.perSide}: <strong>{list(loading.perSide)}</strong>
              </>
            ) : (
              <strong>{t.emptyBar}</strong>
            )}
          </p>
          {loading.perSide.length > 0 && (
            <div class="sleeve" aria-hidden="true">
              {loading.perSide.map((kg, i) => (
                <span key={i} class={`plate p${String(kg).replace('.', '_')}`} style={{ height: `${heightOf(kg)}px` }}>
                  {kg}
                </span>
              ))}
            </div>
          )}
          {parts.length > 0 && <p class="change">{t.change(parts.join(', '))}</p>}
          {loading.shortKg > 0 && <p class="short">{t.short(String(loading.totalKg), String(loading.shortKg))}</p>}
        </>
      )}
      <div class="plates-foot">
        <span class="muted small">
          {settings.collarKg > 0 ? t.barAndCollars(String(settings.barKg), String(settings.collarKg)) : t.bar(String(settings.barKg))}
        </span>
        <button type="button" class="link small" onClick={() => void settingsService.update({ noBarExercises: [...settings.noBarExercises, key] })}>
          {t.hide}
        </button>
      </div>
    </div>
  );
}
