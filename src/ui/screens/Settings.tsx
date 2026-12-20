import { strings } from '../../config/strings';
import type { Settings as SettingsData } from '../../domain/types';
import { settingsService } from '../../services';
import { useSettings } from '../../services/settingsService';
import { isIos, isStandalone, pwa } from '../../services/pwaService';
import { Check, NumberField, Select } from '../fields';
import { usePwa } from '../hooks';
import { repoUrl } from '../../config/links';
import { SyncCard } from '../SyncCard';

const t = strings.settings;

export function Settings() {
  const { canInstall } = usePwa();
  const s = useSettings(settingsService);
  const set = (patch: Partial<Omit<SettingsData, 'updatedAt'>>) => void settingsService.update(patch);
  /** Ignores an empty or invalid number while it is being typed. */
  const num = (key: 'defaultRestSec' | 'weightStepKg', min: number) => (v: number) => {
    if (Number.isFinite(v) && v >= min) set({ [key]: v });
  };
  return (
    <>
      <section class="card">
        {isStandalone() ? (
          <p>{t.installed}</p>
        ) : canInstall ? (
          <button class="button" onClick={() => void pwa.install()}>
            {t.install}
          </button>
        ) : (
          <p>{isIos() ? t.iosHint : t.installHelp}</p>
        )}
      </section>

      <section class="card" aria-labelledby="set-training">
        <h2 id="set-training">{t.trainingTitle}</h2>
        <div class="fields">
          <NumberField label={t.rest} value={s.defaultRestSec} integer hint={t.restHint} onChange={num('defaultRestSec', 1)} />
          <NumberField label={t.step} value={s.weightStepKg} onChange={num('weightStepKg', 0.01)} />
          <Check label={t.warmupRest} checked={s.restTimerForWarmups} onChange={(v) => set({ restTimerForWarmups: v })} />
          <Check label={t.rpe} checked={s.rpeEntry} onChange={(v) => set({ rpeEntry: v })} />
        </div>
      </section>

      <section class="card" aria-labelledby="set-sound">
        <h2 id="set-sound">{t.soundTitle}</h2>
        <div class="fields">
          <Check label={t.sound} checked={s.sound} onChange={(v) => set({ sound: v })} />
          <div class="field">
            <label for="volume">{t.volume}</label>
            <input
              id="volume"
              type="range"
              min="0"
              max="1"
              step="0.1"
              value={s.volume}
              disabled={!s.sound}
              onInput={(e) => set({ volume: Number(e.currentTarget.value) })}
            />
          </div>
          <Check label={t.silent} checked={s.soundInSilentMode} onChange={(v) => set({ soundInSilentMode: v })} />
          <small class="muted">{t.silentHint}</small>
          <Check label={t.vibration} checked={s.vibration} onChange={(v) => set({ vibration: v })} />
          <Check label={t.awake} checked={s.keepScreenAwake} onChange={(v) => set({ keepScreenAwake: v })} />
        </div>
      </section>

      <section class="card" aria-labelledby="set-look">
        <h2 id="set-look">{t.appearance}</h2>
        <Select
          label={t.theme}
          value={s.theme}
          options={(Object.keys(t.themes) as SettingsData['theme'][]).map((value) => ({ value, label: t.themes[value] }))}
          onChange={(theme) => set({ theme })}
        />
      </section>

      <SyncCard />

      <section class="card">
        <a href="#/settings/data">{t.data}</a>
      </section>
      <section class="card">
        <h2>{t.privacyTitle}</h2>
        <p>{t.privacy}</p>
      </section>
      <section class="card" aria-labelledby="about-title">
        <h2 id="about-title">{t.aboutTitle}</h2>
        <p class="muted">{t.version(__APP_VERSION__)}</p>
        <p>
          <a href={repoUrl()} target="_blank" rel="noopener noreferrer">
            {t.github}
          </a>
        </p>
      </section>
    </>
  );
}
