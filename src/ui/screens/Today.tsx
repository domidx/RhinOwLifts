import { useState } from 'preact/hooks';
import { strings } from '../../config/strings';
import { planService } from '../../services';

const NOTICE_KEY = 'rhinowlifts.storageNotice';

function noticeSeen() {
  try {
    return localStorage.getItem(NOTICE_KEY) === 'seen';
  } catch {
    return false;
  }
}

export function Today() {
  const [message, setMessage] = useState<string>();
  const [showNotice, setShowNotice] = useState(() => !noticeSeen());

  const dismiss = () => {
    try {
      localStorage.setItem(NOTICE_KEY, 'seen');
    } catch {
      // The notice simply shows again next time.
    }
    setShowNotice(false);
    void navigator.storage?.persist?.();
  };

  const loadSample = () =>
    planService.loadSample().then(
      () => setMessage(strings.today.sampleLoaded),
      () => setMessage(strings.status.storageError),
    );

  return (
    <>
      {showNotice && (
        <section class="card">
          <p>{strings.today.storageNotice}</p>
          <button class="button secondary" onClick={dismiss}>
            {strings.today.dismiss}
          </button>
        </section>
      )}
      <section class="card">
        <p>{strings.today.noLog}</p>
        <p class="muted">{strings.today.hint}</p>
        <button class="button" onClick={() => void loadSample()}>
          {strings.today.loadSample}
        </button>
        <p role="status">{message}</p>
      </section>
    </>
  );
}
