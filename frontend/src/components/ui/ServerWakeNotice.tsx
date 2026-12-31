import { useEffect, useState } from 'react';
import { subscribeToServerWake } from '../../lib/serverWake';
import './ServerWakeNotice.css';

/** Shown after a request waits 3 seconds, e.g. while Render wakes the free API. */
export function ServerWakeNotice() {
  const [waking, setWaking] = useState(false);

  useEffect(() => subscribeToServerWake(setWaking), []);

  if (!waking) return null;
  return (
    <div className="server-wake" role="status" aria-live="polite">
      <span className="server-wake-spinner" aria-hidden="true" />
      Waking up server… This can take up to a minute on the first visit.
    </div>
  );
}
