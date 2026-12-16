import { useEffect, useState } from 'react';
import { Card } from '../../components/ui/Card';
import { Button } from '../../components/ui/Button';
import { MathText } from '../../components/ui/MathText';
import {
  loadAllExams,
  type TeacherExam,
} from '../../data/examEntry';

export default function ExamBankSection() {
  const [ended, setEnded] = useState<TeacherExam[]>([]);
  const [openId, setOpenId] = useState<string | null>(null);
  const [showAnswers, setShowAnswers] = useState<Record<string, boolean>>({});
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    setLoading(true);
    const all = loadAllExams();
    setEnded(all.filter((e) => e.status === 'ended'));
    setLoading(false);
  }, []);

  if (loading) {
    return <div className="sp-loading">Loading exam bank…</div>;
  }

  return (
    <div className="sp-section">
      <div className="sp-section-head">
        <h2>Exam Bank</h2>
      </div>

      <div className="sp-note">
        Past exams you can practise with. Questions are shown after the exam
        has ended. Practice mode does not affect your real results.
      </div>

      {ended.length === 0 ? (
        <Card>
          <p className="sp-empty">
            No past exams yet. They will appear here once an exam has ended.
          </p>
        </Card>
      ) : (
        <div className="sp-section">
          {ended.map((exam) => {
            const isOpen = openId === exam.id;
            const answers = !!showAnswers[exam.id];
            return (
              <Card key={exam.id}>
                <div className="oe-card-head">
                  <div>
                    <h3 className="oe-title">{exam.title}</h3>
                    <div className="oe-course">
                      {exam.course} · {exam.questions.length} questions ·{' '}
                      {exam.durationMinutes} min
                    </div>
                  </div>
                  <span className="sp-badge sp-badge--ended">ended</span>
                </div>

                <div className="oe-actions" style={{ marginTop: 10 }}>
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => setOpenId(isOpen ? null : exam.id)}
                    aria-expanded={isOpen}
                  >
                    {isOpen ? 'Hide' : 'Practise'}
                  </Button>
                </div>

                {isOpen && (
                  <div className="sp-bank-body">
                    <div className="sp-head-actions" style={{ marginBottom: 12 }}>
                      <Button
                        size="sm"
                        variant="ghost"
                        onClick={() =>
                          setShowAnswers((s) => ({
                            ...s,
                            [exam.id]: !s[exam.id],
                          }))
                        }
                      >
                        {answers ? 'Hide answers' : 'Show answers'}
                      </Button>
                    </div>

                    {exam.questions.length === 0 ? (
                      <div className="sp-note">This exam had no questions.</div>
                    ) : (
                      <ol className="sp-bank-questions">
                        {exam.questions.map((q) => (
                          <li key={q.id} className="sp-bank-question">
                            <div className="sp-bank-prompt">
                              <MathText text={q.prompt} />
                            </div>
                            <ul className="sp-bank-opts">
                              {q.options.map((opt, i) => (
                                <li
                                  key={i}
                                  className={
                                    answers && q.correctOption === i
                                      ? 'is-correct'
                                      : ''
                                  }
                                >
                                  {String.fromCharCode(65 + i)}.{' '}
                                  <MathText text={opt} />
                                  {answers && q.correctOption === i ? ' ✓' : ''}
                                </li>
                              ))}
                            </ul>
                          </li>
                        ))}
                      </ol>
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
