import { useCallback, useEffect, useState } from 'react';
import { Card } from '../../components/ui/Card';
import { Button } from '../../components/ui/Button';
import { Modal } from '../../components/ui/Modal';
import { apiFetch } from '../../lib/authApi';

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
  const [reveal, setReveal] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const loadStatus = useCallback(async () => {
    try {
      const res = await apiFetch('/admin/platform/status');
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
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
        body: JSON.stringify({ code: pin }),
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      setReveal(pin);
      await loadStatus();
    } catch {
      setError('Could not generate a new platform PIN.');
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
        The Platform PIN gates the platform itself (lockdown / maintenance /
        examiner authorization). It is <strong>not</strong> the exam code —
        exam codes are issued by SuperAdmin in Release Exams when they click
        Start.
      </div>

      {error && (
        <div className="sys-error" role="alert">{error}</div>
      )}

      <Card>
        {!status ? (
          <p style={{ margin: 0, color: 'var(--text-muted)' }}>
            Loading platform PIN status…
          </p>
        ) : status.code_issued ? (
          <>
            <p style={{ marginTop: 0 }}>
              <strong>Platform PIN is active.</strong>
            </p>
            <p style={{ color: 'var(--text-muted)', fontSize: 13 }}>
              The PIN is hashed — it cannot be viewed. Rotate to generate a
              new one.
            </p>
            <div className="sys-row-actions" style={{ marginTop: 12, justifyContent: 'flex-start' }}>
              <Button onClick={() => void generateNew()} disabled={busy}>
                {busy ? 'Generating…' : 'Rotate PIN'}
              </Button>
            </div>
          </>
        ) : (
          <>
            <p style={{ marginTop: 0 }}>
              <strong>No Platform PIN set.</strong> Generate one to enable
              platform-level authentication.
            </p>
            <div className="sys-row-actions" style={{ marginTop: 12, justifyContent: 'flex-start' }}>
              <Button onClick={() => void generateNew()} disabled={busy}>
                {busy ? 'Generating…' : 'Generate PIN'}
              </Button>
            </div>
          </>
        )}
      </Card>

      <div className="sys-note">
        <strong>Note:</strong> PIN enforcement on SuperAdmin&rsquo;s Start
        action is not wired yet.
      </div>

      <Modal
        open={!!reveal}
        onClose={() => setReveal(null)}
        title="Platform PIN generated"
      >
        {reveal && (
          <>
            <p style={{ marginTop: 0, color: 'var(--text-muted)' }}>
              Share this PIN with the examiners (SuperAdmin). It will{' '}
              <strong>not</strong> be shown again.
            </p>
            <div className="sys-pin-display">{reveal}</div>
            <div className="form-actions">
              <Button onClick={() => setReveal(null)}>I&rsquo;ve copied it</Button>
            </div>
          </>
        )}
      </Modal>
    </div>
  );
}
