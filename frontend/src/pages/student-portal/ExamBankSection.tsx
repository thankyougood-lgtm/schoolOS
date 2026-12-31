import { useCallback, useEffect, useState } from 'react';
import { Card } from '../../components/ui/Card';
import { Button } from '../../components/ui/Button';
import { MathText } from '../../components/ui/MathText';
import { apiJson } from '../../lib/authApi';

interface PracticeExam {
  id: string;
  title: string;
  duration_minutes: number;
}

interface PracticeQuestion {
  id: string;
  order: number;
  prompt: string;
  options: string[];
  points: number;
}

interface PracticeDetail {
  exam_id: string;
  title: string;
  questions: PracticeQuestion[];
}

interface GradeResult {
  total_score: number;
  max_score: number;
  results: {
    question_id: string;
    selected_option: number | null;
    correct_option: number;
    is_correct: boolean;
    points: number;
  }[];
}

export default function ExamBankSection() {
  const [exams, setExams] = useState<PracticeExam[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [openId, setOpenId] = useState<string | null>(null);
  const [detail, setDetail] = useState<PracticeDetail | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [answers, setAnswers] = useState<Record<string, number>>({});
  const [grade, setGrade] = useState<GradeResult | null>(null);
  const [grading, setGrading] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      setExams(await apiJson<PracticeExam[]>('/practice'));
    } catch {
      setError('Could not load the practice bank from the server.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  async function openExam(examId: string) {
    if (openId === examId) {
      setOpenId(null);
      setDetail(null);
      return;
    }
    setOpenId(examId);
    setDetail(null);
    setAnswers({});
    setGrade(null);
    setDetailLoading(true);
    try {
      setDetail(await apiJson<PracticeDetail>(`/practice/${examId}`));
    } catch {
      setError('Could not load this practice exam.');
    } finally {
      setDetailLoading(false);
    }
  }

  async function submitPractice(examId: string) {
    if (!detail) return;
    setGrading(true);
    setError(null);
    try {
      const res = await apiJson<GradeResult>(`/practice/${examId}/grade`, {
        method: 'POST',
        body: JSON.stringify({ answers }),
      });
      setGrade(res);
    } catch {
      setError('Could not grade your practice attempt.');
    } finally {
      setGrading(false);
    }
  }

  if (loading) {
    return <div className="sp-loading">Loading exam bank…</div>;
  }

  return (
    <div className="sp-section">
      <div className="sp-section-head">
        <h2>Exam Bank</h2>
        <div className="sp-head-actions">
          <Button variant="ghost" size="sm" onClick={() => void load()}>
            Refresh
          </Button>
        </div>
      </div>

      <div className="sp-note">
        Past exams you can practise with. Only archived exams appear here.
        Practice does not affect your real results.
      </div>

      {error && <div className="sp-error" role="alert">{error}</div>}

      {exams.length === 0 ? (
        <Card>
          <p className="sp-empty">
            No past exams yet. They appear here after an exam is archived.
          </p>
        </Card>
      ) : (
        <div className="sp-section">
          {exams.map((exam) => {
            const isOpen = openId === exam.id;
            return (
              <Card key={exam.id}>
                <div className="oe-card-head">
                  <div>
                    <h3 className="oe-title">{exam.title}</h3>
                    <div className="oe-course">{exam.duration_minutes} min</div>
                  </div>
                  <span className="sp-badge sp-badge--ended">archived</span>
                </div>

                <div className="oe-actions" style={{ marginTop: 10 }}>
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => void openExam(exam.id)}
                    aria-expanded={isOpen}
                  >
                    {isOpen ? 'Hide' : 'Practise'}
                  </Button>
                </div>

                {isOpen && (
                  <div className="sp-bank-body">
                    {detailLoading && <div className="sp-loading">Loading questions…</div>}
                    {detail && detail.exam_id === exam.id && (
                      <>
                        {detail.questions.length === 0 ? (
                          <div className="sp-note">This exam had no questions.</div>
                        ) : (
                          <ol className="sp-bank-questions">
                            {detail.questions.map((q) => {
                              const result = grade?.results.find(
                                (r) => r.question_id === q.id,
                              );
                              return (
                                <li key={q.id} className="sp-bank-question">
                                  <div className="sp-bank-prompt">
                                    <MathText text={q.prompt} />
                                  </div>
                                  <div role="radiogroup" aria-label={`Question ${q.order}`}>
                                    {q.options.map((opt, i) => {
                                      const isCorrect = result?.correct_option === i;
                                      return (
                                        <label
                                          key={i}
                                          style={{
                                            display: 'flex',
                                            gap: 8,
                                            padding: '4px 0',
                                            color: grade
                                              ? isCorrect
                                                ? 'var(--success, #16a34a)'
                                                : undefined
                                              : undefined,
                                          }}
                                        >
                                          <input
                                            type="radio"
                                            name={`practice-${q.id}`}
                                            checked={answers[q.id] === i}
                                            disabled={!!grade}
                                            onChange={() =>
                                              setAnswers((a) => ({ ...a, [q.id]: i }))
                                            }
                                          />
                                          <span>
                                            {String.fromCharCode(65 + i)}.{' '}
                                            <MathText text={opt} />
                                            {grade && isCorrect ? ' ✓' : ''}
                                          </span>
                                        </label>
                                      );
                                    })}
                                  </div>
                                </li>
                              );
                            })}
                          </ol>
                        )}

                        {grade ? (
                          <div className="sp-success" role="status" style={{ marginTop: 12 }}>
                            Score: {grade.total_score} / {grade.max_score}
                            {' '}
                            <Button
                              size="sm"
                              variant="ghost"
                              onClick={() => {
                                setGrade(null);
                                setAnswers({});
                              }}
                            >
                              Try again
                            </Button>
                          </div>
                        ) : (
                          detail.questions.length > 0 && (
                            <div className="sp-form-actions" style={{ marginTop: 12 }}>
                              <Button
                                size="sm"
                                onClick={() => void submitPractice(exam.id)}
                                disabled={grading}
                              >
                                {grading ? 'Grading…' : 'Check answers'}
                              </Button>
                            </div>
                          )
                        )}
                      </>
                    )}
                  </div>
                )}
              </Card>
            );
          })}
        </div>
      )}
    </div>
  );
}
