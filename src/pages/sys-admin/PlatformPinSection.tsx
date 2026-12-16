import { useState } from 'react';
import { Card } from '../../components/ui/Card';
import { Button } from '../../components/ui/Button';
import { Modal } from '../../components/ui/Modal';
import { useAuth } from '../../lib/useAuth';
import {
  loadPlatformPin,
  savePlatformPin,
  hashPin,
  generatePin,
  type PlatformPinState,
} from '../../data/platformPin';
import { logAudit } from '../../data/superAdmin';

export default function PlatformPinSection() {
  const { user } = useAuth();
  const [pinState, setPinState] = useState<PlatformPinState | null>(() =>
    loadPlatformPin(),
  );
  const [reveal, setReveal] = useState<string | null>(null);

  function generateNew() {
    if (!user) return;
    const pin = generatePin();
    const next: PlatformPinState = {
      hash: hashPin(pin),
      rotatedAt: new Date().toISOString(),
      rotatedBy: user.id,
      rotatedByName: user.name,
    };
    savePlatformPin(next);
    logAudit(
      user,
      pinState ? 'platform.pin.rotate' : 'platform.pin.create',
      'platform',
      'pin',
      {},
    );
    setPinState(next);
    setReveal(pin);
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

      <Card>
        {pinState ? (
          <>
            <p style={{ marginTop: 0 }}>
              <strong>Platform PIN is active.</strong> Last rotated{' '}
              {new Date(pinState.rotatedAt).toLocaleString()} by{' '}
              {pinState.rotatedByName}.
            </p>
            <p style={{ color: 'var(--text-muted)', fontSize: 13 }}>
              The PIN is hashed — it cannot be viewed. Rotate to generate a
              new one.
            </p>
            <div className="sys-row-actions" style={{ marginTop: 12, justifyContent: 'flex-start' }}>
              <Button onClick={generateNew}>Rotate PIN</Button>
            </div>
          </>
        ) : (
          <>
            <p style={{ marginTop: 0 }}>
              <strong>No Platform PIN set.</strong> Generate one to enable
              platform-level authentication.
            </p>
            <div className="sys-row-actions" style={{ marginTop: 12, justifyContent: 'flex-start' }}>
              <Button onClick={generateNew}>Generate PIN</Button>
            </div>
          </>
        )}
      </Card>

      <div className="sys-note">
        <strong>Note:</strong> PIN enforcement on SuperAdmin&rsquo;s Start
        action is not wired yet. Say the word and I&rsquo;ll add it — SuperAdmin
        will be required to enter the current PIN to start an exam.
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
            <p style={{ fontSize: 12, color: 'var(--text-muted)', textAlign: 'center' }}>
              Real backend: stored as a hash. Only the person who generated it
              sees the plaintext once.
            </p>
            <div className="form-actions">
              <Button onClick={() => setReveal(null)}>I&rsquo;ve copied it</Button>
            </div>
          </>
        )}
      </Modal>
    </div>
  );
}
