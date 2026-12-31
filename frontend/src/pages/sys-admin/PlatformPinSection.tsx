import { useCallback, useEffect, useState } from 'react';
import { Card } from '../../components/ui/Card';
import { Button } from '../../components/ui/Button';
import { Modal } from '../../components/ui/Modal';
import { apiFetch, apiJson, responseError } from '../../lib/authApi';

interface PlatformStatus {
  locked: boolean;
  code_issued: boolean;
}

function generatePin(): string {
  return String(Math.floor(100000 + Math.random() * 900000));
}

export default function PlatformPinSection() {
  const [status, setStatus] = useState<PlatformStatus | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [reveal, setReveal] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [showUnlock, setShowUnlock] = useState(false);
  const [unlockCode, setUnlockCode] = useState('');
  const [unlockError, setUnlockError] = useState<string | null>(null);

  const loadStatus = useCallback(async () => {
    try {
      const res = await apiFetch('/admin/platform/status');
      if (!res.ok) throw await responseError(res);
      setStatus((await res.json()) as PlatformStatus);
      setError(null);
    } catch {
      setError('Could not load the platform PIN status.');
    }
  }, []);

  useEffect(() => {
    void loadStatus();
  }, [loadStatus]);

  async function generateNew() {
    setBusy(true);
    setError(null);
    const pin = generatePin();
    try {
      const res = await apiFetch('/admin/platform/code', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ code: pin }),
      });
      if (!res.ok) throw await responseError(res);
      setReveal(pin);
      await loadStatus();
    } catch {
      setError('Could not generate a new platform PIN.');
    } finally {
      setBusy(false);
    }
  }

  async function lockPlatform() {
    if (!window.confirm(
      'Lock the platform now? Students, teachers and SuperAdmins lose access until you unlock it with the platform PIN.'
    )) return;
    setBusy(true);
    setError(null);
    try {
      await apiJson('/admin/platform/lock', { method: 'POST' });
      setNotice('Platform locked. Only the platform PIN page remains reachable for unlock.');
      await loadStatus();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not lock the platform.');
    } finally {
      setBusy(false);
    }
  }

  async function unlockPlatform() {
    if (!unlockCode.trim()) {
      setUnlockError('Enter the platform PIN.');
      return;
    }
    setBusy(true);
    setUnlockError(null);
    try {
      const res = await apiFetch('/admin/platform/unlock', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ code: unlockCode.trim() }),
      });
      if (!res.ok) throw await responseError(res);
      setUnlockCode('');
      setShowUnlock(false);
      setNotice('Platform unlocked.');
      await loadStatus();
    } catch (err) {
      setUnlockCode('');
      setUnlockError(err instanceof Error ? err.message : 'Could not unlock the platform.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="sys-section">
      <div className="sys-section-head">
        <h2>Platform PIN</h2>
      </div>

      <div className="sys-note">
        The Platform PIN gates the platform itself (lockdown / maintenance).
        It is <strong>not</strong> the exam code — exam codes are issued by
        SuperAdmin in Release Exams when they click Start.
      </div>

      {notice && <div className="sys-note" role="status">{notice}</div>}
      {error && <div className="sys-error" role="alert">{error}</div>}

      <Card>
        {!status ? (
          <p style={{ margin: 0, color: 'var(--text-muted)' }}>
            Loading platform PIN status…
          </p>
        ) : (
          <>
            <p style={{ marginTop: 0 }}>
              <strong>
                Platform is {status.locked ? 'LOCKED' : 'unlocked'}.
              </strong>{' '}
              {status.code_issued ? 'A PIN is set.' : 'No PIN is set yet.'}
            </p>
            <div className="sys-row-actions" style={{ marginTop: 12, justifyContent: 'flex-start' }}>
              <Button onClick={() => void generateNew()} disabled={busy}>
                {busy ? 'Working…' : status.code_issued ? 'Rotate PIN' : 'Generate PIN'}
              </Button>
              {status.locked ? (
                <Button variant="outline" onClick={() => { setShowUnlock(true); setUnlockError(null); }} disabled={busy}>
                  Unlock platform
                </Button>
              ) : (
                <Button variant="ghost" onClick={() => void lockPlatform()} disabled={busy}>
                  Lock platform
                </Button>
              )}
            </div>
            <p style={{ color: 'var(--text-muted)', fontSize: 12, marginBottom: 0 }}>
              The PIN is stored hashed. When you generate one it is shown once.
            </p>
          </>
        )}
      </Card>

      <Modal open={!!reveal} onClose={() => setReveal(null)} title="Platform PIN generated">
        {reveal && (
          <>
            <p style={{ marginTop: 0, color: 'var(--text-muted)' }}>
              Keep this PIN safe — you need it to unlock the platform. It will{' '}
              <strong>not</strong> be shown again.
            </p>
            <div className="sys-pin-display">{reveal}</div>
            <div className="form-actions">
              <Button onClick={() => setReveal(null)}>I&rsquo;ve copied it</Button>
            </div>
          </>
        )}
      </Modal>

      <Modal open={showUnlock} onClose={() => setShowUnlock(false)} title="Unlock platform">
        <div className="form-field">
          <label htmlFor="unlock-pin">Platform PIN</label>
          <input
            id="unlock-pin"
            type="password"
            className="form-input"
            value={unlockCode}
            onChange={(e) => setUnlockCode(e.target.value)}
            autoComplete="off"
            autoFocus
          />
        </div>
        {unlockError && <div className="sys-error" role="alert">{unlockError}</div>}
        <div className="form-actions">
          <Button variant="ghost" onClick={() => setShowUnlock(false)}>Cancel</Button>
          <Button onClick={() => void unlockPlatform()} disabled={busy}>
            {busy ? 'Unlocking…' : 'Unlock'}
          </Button>
        </div>
      </Modal>
    </div>
  );
}
