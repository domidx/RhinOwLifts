import { strings } from '../../config/strings';
import { isIos, isStandalone, pwa } from '../../services/pwaService';
import { usePwa } from '../hooks';

const t = strings.settings;

export function Settings() {
  const { canInstall } = usePwa();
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
      <section class="card">
        <a href="#/settings/data">{t.data}</a>
      </section>
      <section class="card">
        <h2>{t.privacyTitle}</h2>
        <p>{t.privacy}</p>
      </section>
      <p class="muted">{t.version(__APP_VERSION__)}</p>
    </>
  );
}
