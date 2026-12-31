import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Card } from '../../components/ui/Card';
import { Button } from '../../components/ui/Button';
import { Modal } from '../../components/ui/Modal';
import { MathText } from '../../components/ui/MathText';
import { API_BASE, apiJson, AuthApiError } from '../../lib/authApi';

interface AvailableExam {
  id: string;
  title: string;
  duration_minutes: number;
  scheduled_end: string | null;
  effective_end: string | null;
}

interface ApiQuestion {
  id: string;
  order: number;
  prompt: string;
  options: string[];
  points: number;
}

interface ApiAnswer {
  question_id: string;
  selected_option: number | null;
  flagged: boolean;
}

interface AttemptState {
  attempt_id: string;
  exam_id: string;
  exam_title: string;
  server_time: string;
  effective_end: string;
  remaining_seconds: number;
  questions: ApiQuestion[];
  answers: ApiAnswer[];
}

interface StartResponse {
  attempt_id: string;
  remaining_seconds: number;
  server_time: string;
  clipped: boolean;
  effective_end: string;
}

interface ReentryResponse {
  resumption_token: string;
  remaining_seconds: number;
  server_time: string;
  effective_end: string;
}

interface AnswerSnapshot {
  question_id: string;
  selected_option: number | null;
  flagged: boolean;
  server_time: string;
  remaining_seconds: number;
}

type Phase = 'list' | 'exam' | 'reentry' | 'submitted' | 'ended';

const ACTIVE_ATTEMPT_KEY = 'chschool-active-attempt';

function mutationId(): string {
  if (typeof crypto !== 'undefined' && 'randomUUID' in crypto) return crypto.randomUUID();
  return `m-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

function saveActiveAttempt(attemptId: string, examId: string): void {
  sessionStorage.setItem(ACTIVE_ATTEMPT_KEY, JSON.stringify({ attemptId, examId }));
}

function loadActiveAttempt(): { attemptId: string; examId: string } | null {
  try {
    const raw = sessionStorage.getItem(ACTIVE_ATTEMPT_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as { attemptId?: string; examId?: string };
    if (parsed.attemptId && parsed.examId) {
      return { attemptId: parsed.attemptId, examId: parsed.examId };
    }
  } catch {
    /* ignore */
  }
  return null;
}

function clearActiveAttempt(): void {
  sessionStorage.removeItem(ACTIVE_ATTEMPT_KEY);
}

function errorCode(err: unknown): string {
  return err instanceof AuthApiError ? err.code : 'http_error';
}

function errorText(err: unknown): string {
  return err instanceof Error ? err.message : 'Something went wrong.';
}

export default function OnlineExamSection() {
  const [phase, setPhase] = useState<Phase>('list');
  const [exams, setExams] = useState<AvailableExam[]>([]);
  const [loading, setLoading] = useState(true);
  const [listError, setListError] = useState<string | null>(null);

  const [codeFor, setCodeFor] = useState<string | null>(null);
  const [code, setCode] = useState('');
  const [startError, setStartError] = useState<string | null>(null);
  const [starting, setStarting] = useState(false);

  const [attempt, setAttempt] = useState<AttemptState | null>(null);
  const [examError, setExamError] = useState<string | null>(null);
  const [savingQuestion, setSavingQuestion] = useState<string | null>(null);
  const [submitNotice, setSubmitNotice] = useState<string | null>(null);
  const [showSubmitConfirm, setShowSubmitConfirm] = useState(false);
  const [nowOffset, setNowOffset] = useState(0);
  const [remaining, setRemaining] = useState(0);

  const [reentryCode, setReentryCode] = useState('');
  const [reentryError, setReentryError] = useState<string | null>(null);
  const [reentryBusy, setReentryBusy] = useState(false);
  const [reentryAttemptId, setReentryAttemptId] = useState<string | null>(null);
  const [endedMessage, setEndedMessage] = useState(
    'This exam has ended. Your attempt was submitted.',
  );

  const lapsedRef = useRef(false);
  const activePhaseRef = useRef<Phase>('list');
  activePhaseRef.current = phase;
  const submittingRef = useRef(false);

  const refreshList = useCallback(async () => {
    setLoading(true);
    setListError(null);
    try {
      const data = await apiJson<AvailableExam[]>('/attempts/available');
      setExams(data);
    } catch {
      setListError('Could not load live exams from the server.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void refreshList();
  }, [refreshList]);

  const enterExam = useCallback((state: AttemptState) => {
    // Re-anchor the countdown on every server response.
    const serverMs = new Date(state.server_time).getTime();
    const offset = serverMs - Date.now();
    setNowOffset(offset);
    const endMs = new Date(state.effective_end).getTime();
    setRemaining(Math.max(0, Math.floor((endMs - serverMs) / 1000)));
    setAttempt(state);
    setExamError(null);
    setSubmitNotice(null);
    lapsedRef.current = false;
    submittingRef.current = false;
    setPhase('exam');
  }, []);

  const loadAttempt = useCallback(
    async (attemptId: string) => {
      try {
        const state = await apiJson<AttemptState>(`/attempts/${attemptId}`);
        enterExam(state);
      } catch (err) {
        const code = errorCode(err);
        if (code === 'reentry_required') {
          setReentryAttemptId(attemptId);
          setReentryCode('');
          setReentryError(null);
          setAttempt(null);
          setPhase('reentry');
        } else if (code === 'exam_ended') {
          clearActiveAttempt();
          setAttempt(null);
          setEndedMessage('This exam has ended. Your attempt was submitted.');
          setPhase('ended');
        } else if (code === 'attempt_invalidated') {
          clearActiveAttempt();
          setAttempt(null);
          setEndedMessage('Your attempt was nullified by your teacher.');
          setPhase('ended');
        } else {
          clearActiveAttempt();
          setAttempt(null);
          setListError(errorText(err));
          setPhase('list');
        }
      }
    },
    [enterExam],
  );

  // On mount, resume an attempt that this tab already started.
  useEffect(() => {
    const active = loadActiveAttempt();
    if (active) {
      void loadAttempt(active.attemptId);
    }
  }, [loadAttempt]);

  // Countdown derived from server time + local elapsed time.
  useEffect(() => {
    if (phase !== 'exam') return;
    const tick = () => {
      if (!attempt) return;
      const serverNow = Date.now() + nowOffset;
      const endMs = new Date(attempt.effective_end).getTime();
      setRemaining(Math.max(0, Math.floor((endMs - serverNow) / 1000)));
    };
    tick();
    const id = setInterval(tick, 1000);
    return () => clearInterval(id);
  }, [phase, attempt, nowOffset]);

  // When the timer reaches zero, ask the server to settle the attempt.
  useEffect(() => {
    if (phase !== 'exam' || !attempt || remaining > 0) return;
    if (submittingRef.current) return;
    submittingRef.current = true;
    void (async () => {
      try {
        await apiJson<AttemptState>(`/attempts/${attempt.attempt_id}`);
        // Still active (extension applied); resuming handles that on next poll.
        submittingRef.current = false;
      } catch (err) {
        const code = errorCode(err);
        if (code === 'exam_ended') {
          clearActiveAttempt();
          setAttempt(null);
          setPhase('ended');
        } else {
          submittingRef.current = false;
        }
      }
    })();
  }, [phase, attempt, remaining]);

  async function startExam(exam: AvailableExam) {
    setStartError(null);
    const candidate = code.trim();
    if (candidate.length < 4) {
      setStartError('Enter the exam code from your teacher.');
      return;
    }
    setStarting(true);
    try {
      const started = await apiJson<StartResponse>(`/attempts/start/${exam.id}`, {
        method: 'POST',
        body: JSON.stringify({ exam_code: candidate }),
      });
      saveActiveAttempt(started.attempt_id, exam.id);
      setCode('');
      setCodeFor(null);
      await loadAttempt(started.attempt_id);
    } catch (err) {
      const ec = errorCode(err);
      if (ec === 'reentry_required') {
        const active = loadActiveAttempt();
        if (active && active.examId === exam.id) {
          setReentryAttemptId(active.attemptId);
          setReentryCode('');
          setReentryError(null);
          setCode('');
          setCodeFor(null);
          setPhase('reentry');
        } else {
          setStartError('This attempt needs a re-entry code. Ask your teacher.');
        }
      } else if (ec === 'exam_code_invalid') {
        setStartError('That code is not correct for this exam.');
      } else if (ec === 'attempt_locked') {
        setStartError('An active session already exists for this exam.');
      } else if (ec === 'exam_ended') {
        setStartError('This exam has ended.');
      } else {
        setStartError(errorText(err));
      }
    } finally {
      setStarting(false);
    }
  }

  // Report away signals. The client only signals; the server decides.
  useEffect(() => {
    function reportAway(type: string) {
      if (activePhaseRef.current !== 'exam') return;
      if (lapsedRef.current) return;
      if (submittingRef.current) return;
      const current = attemptRef.current;
      if (!current) return;
      lapsedRef.current = true;
      // Drop all exam content from the screen before contacting the server.
      setAttempt(null);
      setReentryAttemptId(current.attempt_id);
      setReentryCode('');
      setReentryError(null);
      setPhase('reentry');
      // keepalive lets the away report survive a reload or tab close.
      const token = sessionStorage.getItem('chschool-access-token');
      const headers: Record<string, string> = { 'Content-Type': 'application/json' };
      if (token) headers.Authorization = `Bearer ${token}`;
      void fetch(`${API_BASE}/attempts/${current.attempt_id}/away`, {
        method: 'POST',
        headers,
        body: JSON.stringify({ type }),
        keepalive: true,
      }).catch(() => {
        /* The re-entry screen still blocks the exam content. */
      });
    }

    function onVisibility() {
      if (document.visibilityState === 'hidden') reportAway('visibility_hidden');
    }
    function onBlur() {
      reportAway('blur');
    }
    function onPageHide() {
      reportAway('pagehide');
    }

    document.addEventListener('visibilitychange', onVisibility);
    window.addEventListener('blur', onBlur);
    window.addEventListener('pagehide', onPageHide);
    return () => {
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('blur', onBlur);
      window.removeEventListener('pagehide', onPageHide);
    };
  }, []);

  const attemptRef = useRef<AttemptState | null>(null);
  attemptRef.current = attempt;

  async function mutateAnswer(
    question: ApiQuestion,
    patch: { selected_option?: number | null; flagged?: boolean },
  ) {
    if (!attempt || savingQuestion) return;
    const previous = attempt.answers.find((a) => a.question_id === question.id) ?? {
      question_id: question.id,
      selected_option: null,
      flagged: false,
    };
    const optimistic: ApiAnswer = { ...previous, ...patch };
    setAttempt((cur) =>
      cur
        ? {
            ...cur,
            answers: [
              ...cur.answers.filter((a) => a.question_id !== question.id),
              optimistic,
            ],
          }
        : cur,
    );
    setSavingQuestion(question.id);
    setExamError(null);
    try {
      const res = await apiJson<AnswerSnapshot>(
        `/attempts/${attempt.attempt_id}/answers/${question.id}`,
        {
          method: 'PUT',
          body: JSON.stringify({ ...patch, mutation_id: mutationId() }),
        },
      );
      setAttempt((cur) => {
        if (!cur) return cur;
        const serverNow = new Date(res.server_time).getTime();
        setNowOffset(serverNow - Date.now());
        return {
          ...cur,
          remaining_seconds: res.remaining_seconds,
          answers: [
            ...cur.answers.filter((a) => a.question_id !== question.id),
            {
              question_id: question.id,
              selected_option: res.selected_option,
              flagged: res.flagged,
            },
          ],
        };
      });
    } catch (err) {
      const ec = errorCode(err);
      if (ec === 'reentry_required') {
        lapsedRef.current = true;
        setAttempt(null);
        setReentryAttemptId(attempt.attempt_id);
        setReentryCode('');
        setReentryError(null);
        setPhase('reentry');
        return;
      }
      if (ec === 'exam_ended') {
        clearActiveAttempt();
        setAttempt(null);
        setEndedMessage('This exam has ended. Your attempt was submitted.');
        setPhase('ended');
        return;
      }
      if (ec === 'attempt_invalidated') {
        clearActiveAttempt();
        setAttempt(null);
        setEndedMessage('Your attempt was nullified by your teacher.');
        setPhase('ended');
        return;
      }
      // Roll back the optimistic update visibly.
      setAttempt((cur) =>
        cur
          ? {
              ...cur,
              answers: [
                ...cur.answers.filter((a) => a.question_id !== question.id),
                previous,
              ],
            }
          : cur,
      );
      setExamError('Could not save that answer. Check your connection and try again.');
    } finally {
      setSavingQuestion(null);
    }
  }

  async function submitExam() {
    if (!attempt || submittingRef.current) return;
    setShowSubmitConfirm(false);
    submittingRef.current = true;
    setExamError(null);
    try {
      await apiJson(`/attempts/${attempt.attempt_id}/submit`, { method: 'POST' });
      clearActiveAttempt();
      setAttempt(null);
      setSubmitNotice('Your exam was submitted. Results appear after your teacher publishes them.');
      setPhase('submitted');
    } catch (err) {
      const ec = errorCode(err);
      if (ec === 'reentry_required') {
        lapsedRef.current = true;
        setAttempt(null);
        setReentryAttemptId(attempt.attempt_id);
        setPhase('reentry');
      } else if (ec === 'exam_ended') {
        clearActiveAttempt();
        setAttempt(null);
        setEndedMessage('This exam has ended. Your attempt was submitted.');
        setPhase('ended');
      } else if (ec === 'attempt_invalidated') {
        clearActiveAttempt();
        setAttempt(null);
        setEndedMessage('Your attempt was nullified by your teacher.');
        setPhase('ended');
      } else {
        submittingRef.current = false;
        setExamError(errorText(err));
      }
    }
  }

  async function submitReentry() {
    if (!reentryAttemptId) return;
    const candidate = reentryCode.trim();
    if (!candidate) {
      setReentryError('Enter the re-entry code from your teacher or SuperAdmin.');
      return;
    }
    setReentryBusy(true);
    setReentryError(null);
    try {
      const res = await apiJson<ReentryResponse>(
        `/attempts/${reentryAttemptId}/reentry`,
        { method: 'POST', body: JSON.stringify({ code: candidate }) },
      );
      // Clear the field on submit; never keep the code.
      setReentryCode('');
      // The resumption token stays in memory only (not persisted).
      void res.resumption_token;
      await loadAttempt(reentryAttemptId);
    } catch (err) {
      setReentryCode('');
      const ec = errorCode(err);
      if (ec === 'reentry_code_invalid') {
        setReentryError('That re-entry code is not valid. Ask your teacher for the code.');
      } else if (ec === 'reentry_rate_limited') {
        setReentryError('Too many wrong attempts. This attempt is locked for a while.');
      } else if (ec === 'exam_ended') {
        clearActiveAttempt();
        setAttempt(null);
        setEndedMessage('This exam has ended. Your attempt was submitted.');
        setPhase('ended');
      } else if (ec === 'attempt_invalidated') {
        clearActiveAttempt();
        setAttempt(null);
        setEndedMessage('Your attempt was nullified by your teacher.');
        setPhase('ended');
      } else {
        setReentryError(errorText(err));
      }
    } finally {
      setReentryBusy(false);
    }
  }

  const answerFor = useMemo(() => {
    const map = new Map<string, ApiAnswer>();
    attempt?.answers.forEach((a) => map.set(a.question_id, a));
    return map;
  }, [attempt]);

  if (phase === 'reentry' && reentryAttemptId) {
    return (
      <div className="sp-section">
        <div className="sp-section-head">
          <h2>Re-entry required</h2>
        </div>
        <Card>
          <p style={{ marginTop: 0 }}>
            You left the exam page. Your attempt is locked and your timer is
            paused until you resume. Ask your teacher or SuperAdmin for the{' '}
            <strong>re-entry code</strong> to continue.
          </p>
          <p style={{ color: 'var(--text-muted)', fontSize: 13 }}>
            The exam code you used to start will not work here.
          </p>
          <div className="form-field">
            <label htmlFor="reentry-code">Re-entry code</label>
            <input
              id="reentry-code"
              className="form-input"
              value={reentryCode}
              onChange={(e) => setReentryCode(e.target.value)}
              autoComplete="off"
              autoFocus
              aria-invalid={reentryError ? true : undefined}
            />
          </div>
          {reentryError && (
            <div className="sp-error" role="alert">{reentryError}</div>
          )}
          <div className="sp-form-actions" style={{ marginTop: 12 }}>
            <Button size="sm" onClick={() => void submitReentry()} disabled={reentryBusy}>
              {reentryBusy ? 'Checking…' : 'Resume exam'}
            </Button>
          </div>
        </Card>
      </div>
    );
  }

  if (phase === 'exam' && attempt) {
    const minutes = Math.floor(remaining / 60);
    const seconds = remaining % 60;
    return (
      <div className="sp-section">
        <div className="sp-section-head">
          <h2>{attempt.exam_title}</h2>
          <div className="sp-head-actions">
            <span
              className="sp-badge sp-badge--live"
              aria-label="Time remaining"
              style={{ fontFamily: 'var(--font-mono)' }}
            >
              {minutes}:{String(seconds).padStart(2, '0')}
            </span>
          </div>
        </div>

        <div className="sp-note">
          Your answers save automatically. Leaving this tab locks the attempt
          until a teacher gives you a re-entry code.
        </div>

        {examError && <div className="sp-error" role="alert">{examError}</div>}

        {attempt.questions.map((q, idx) => {
          const answer = answerFor.get(q.id);
          return (
            <Card key={q.id}>
              <div className="oe-card-head">
                <div>
                  <div className="oe-meta-label">Question {idx + 1} · {q.points} pt</div>
                  <div className="oe-title">
                    <MathText text={q.prompt} />
                  </div>
                </div>
                <Button
                  size="sm"
                  variant={answer?.flagged ? 'primary' : 'outline'}
                  onClick={() => void mutateAnswer(q, { flagged: !answer?.flagged })}
                  aria-pressed={!!answer?.flagged}
                >
                  {answer?.flagged ? 'Flagged' : 'Flag'}
                </Button>
              </div>

              <div role="radiogroup" aria-label={`Question ${idx + 1} options`}>
                {q.options.map((opt, i) => {
                  const selected = answer?.selected_option === i;
                  return (
                    <label
                      key={i}
                      style={{
                        display: 'flex',
                        gap: 8,
                        alignItems: 'flex-start',
                        padding: '6px 0',
                        cursor: 'pointer',
                      }}
                    >
                      <input
                        type="radio"
                        name={`q-${q.id}`}
                        checked={selected}
                        onChange={() => void mutateAnswer(q, { selected_option: i })}
                      />
                      <span>
                        {String.fromCharCode(65 + i)}. <MathText text={opt} />
                      </span>
                    </label>
                  );
                })}
              </div>

              <div className="oe-actions" style={{ marginTop: 8 }}>
                <Button
                  size="sm"
                  variant="ghost"
                  onClick={() => void mutateAnswer(q, { selected_option: null })}
                  disabled={answer?.selected_option === null || answer?.selected_option === undefined}
                >
                  Clear answer
                </Button>
                {savingQuestion === q.id && (
                  <span style={{ fontSize: 12, color: 'var(--text-muted)' }}>Saving…</span>
                )}
              </div>
            </Card>
          );
        })}

        <Card>
          <Button onClick={() => setShowSubmitConfirm(true)}>
            Submit exam
          </Button>
        </Card>

        <Modal
          open={showSubmitConfirm}
          onClose={() => setShowSubmitConfirm(false)}
          title="Submit exam?"
        >
          {(() => {
            const unanswered = attempt.questions.filter((q) => {
              const a = answerFor.get(q.id);
              return !a || a.selected_option === null;
            }).length;
            return (
              <p style={{ marginTop: 0, color: 'var(--text-muted)' }}>
                {unanswered > 0
                  ? `You have ${unanswered} unanswered question(s). Submit anyway?`
                  : 'You cannot change your answers after submitting.'}
              </p>
            );
          })()}
          <div className="form-actions">
            <Button variant="ghost" onClick={() => setShowSubmitConfirm(false)}>Cancel</Button>
            <Button onClick={() => void submitExam()}>Submit now</Button>
          </div>
        </Modal>
      </div>
    );
  }

  if (phase === 'submitted') {
    return (
      <div className="sp-section">
        <div className="sp-section-head"><h2>Online Exam</h2></div>
        <Card>
          <p style={{ marginTop: 0 }}>{submitNotice}</p>
          <Button
            size="sm"
            onClick={() => {
              setPhase('list');
              void refreshList();
            }}
          >
            Back to live exams
          </Button>
        </Card>
      </div>
    );
  }

  if (phase === 'ended') {
    return (
      <div className="sp-section">
        <div className="sp-section-head"><h2>Online Exam</h2></div>
        <Card>
          <p style={{ marginTop: 0 }}>{endedMessage}</p>
          <Button
            size="sm"
            onClick={() => {
              setPhase('list');
              void refreshList();
            }}
          >
            Back to live exams
          </Button>
        </Card>
      </div>
    );
  }

  if (loading) {
    return <div className="sp-loading">Loading exams…</div>;
  }

  return (
    <div className="sp-section">
      <div className="sp-section-head">
        <h2>Online Exam</h2>
        <div className="sp-head-actions">
          <Button variant="ghost" size="sm" onClick={() => void refreshList()}>
            Refresh
          </Button>
        </div>
      </div>

      {listError && <div className="sp-error" role="alert">{listError}</div>}

      {exams.length === 0 ? (
        <Card>
          <p className="sp-empty">
            No live exams right now. An exam appears here only after a
            SuperAdmin starts it.
          </p>
        </Card>
      ) : (
        <div className="sp-section">
          {exams.map((exam) => (
            <Card key={exam.id}>
              <div className="oe-card-head">
                <div>
                  <h3 className="oe-title">{exam.title}</h3>
                  <div className="oe-course">
                    {exam.duration_minutes} min · ends{' '}
                    {exam.effective_end
                      ? new Date(exam.effective_end).toLocaleString()
                      : 'when the SuperAdmin ends it'}
                  </div>
                </div>
                <span className="sp-badge sp-badge--live">live</span>
              </div>

              <div className="oe-actions">
                <Button
                  size="sm"
                  onClick={() => {
                    setCodeFor(exam.id);
                    setCode('');
                    setStartError(null);
                  }}
                >
                  Enter Exam
                </Button>
              </div>

              {codeFor === exam.id && (
                <div className="oe-code-box">
                  <div className="form-field">
                    <label htmlFor={`code-${exam.id}`}>Exam code</label>
                    <input
                      id={`code-${exam.id}`}
                      className="form-input"
                      value={code}
                      onChange={(e) => setCode(e.target.value)}
                      placeholder="Code from your teacher"
                      autoComplete="off"
                      autoFocus
                    />
                  </div>
                  {startError && <div className="sp-error" role="alert">{startError}</div>}
                  <div className="sp-form-actions">
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => {
                        setCodeFor(null);
                        setCode('');
                        setStartError(null);
                      }}
                    >
                      Cancel
                    </Button>
                    <Button
                      size="sm"
                      onClick={() => void startExam(exam)}
                      disabled={starting}
                    >
                      {starting ? 'Starting…' : 'Start Exam'}
                    </Button>
                  </div>
                </div>
              )}
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
