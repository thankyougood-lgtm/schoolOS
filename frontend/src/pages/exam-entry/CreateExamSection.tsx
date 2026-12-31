import { Fragment, useEffect, useState, type FormEvent } from 'react';
import { useNavigate, useOutletContext, useSearchParams } from 'react-router-dom';
import { Card } from '../../components/ui/Card';
import { Button } from '../../components/ui/Button';
import { MathText } from '../../components/ui/MathText';
import { useAuth } from '../../lib/useAuth';
import { apiJson } from '../../lib/authApi';
import type { ExamEntryOutletContext } from '../ExamEntryPage';

interface FormQuestion {
  id: string; // server id when it starts with a real id, local "nq-" otherwise
  prompt: string;
  options: [string, string, string, string];
  correctOption: 0 | 1 | 2 | 3;
  points: number;
}

interface FormData {
  title: string;
  durationMinutes: string;
  scheduledStart: string;
  scheduledEnd: string;
  targetGrades: string[];
  targetSections: string[];
  questions: FormQuestion[];
}

interface ApiExam {
  id: string;
  course_id: string;
  title: string;
  duration_minutes: number;
  scheduled_start: string | null;
  scheduled_end: string | null;
  status: string;
  target_grades: string[];
  target_sections: string[];
}

const GRADES = ['Grade 9', 'Grade 10', 'Grade 11', 'Grade 12'];
const SECTIONS = ['A', 'B', 'C'];

interface ApiQuestion {
  id: string;
  order: number;
  prompt: string;
  options: string[];
  correct_option: number;
  points: number;
}

const EMPTY_FORM: FormData = {
  title: '',
  durationMinutes: '60',
  scheduledStart: '',
  scheduledEnd: '',
  targetGrades: [],
  targetSections: [],
  questions: [],
};

function newQuestionId(): string {
  return `nq-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
}

function blankQuestion(): FormQuestion {
  return {
    id: newQuestionId(),
    prompt: '',
    options: ['', '', '', ''],
    correctOption: 0,
    points: 5,
  };
}

function toLocalInput(iso: string | null): string {
  if (!iso) return '';
  const d = new Date(iso);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

function toIso(value: string): string {
  return new Date(value).toISOString();
}

function validateQuestion(q: FormQuestion): string | null {
  if (q.prompt.trim().length < 1) return 'Question prompt is required.';
  if (q.options.some((o) => o.trim().length === 0)) return 'All 4 options are required.';
  if (!Number.isFinite(q.points) || q.points < 1 || q.points > 100) return 'Points must be between 1 and 100.';
  return null;
}

function validateForm(form: FormData): Record<string, string> {
  const errs: Record<string, string> = {};
  if (form.title.trim().length < 2) errs.title = 'Title must be at least 2 characters.';
  const dur = parseInt(form.durationMinutes, 10);
  if (!Number.isFinite(dur) || dur < 1 || dur > 600) errs.durationMinutes = 'Duration must be 1–600 minutes.';
  if (!!form.scheduledStart !== !!form.scheduledEnd) {
    errs.scheduledEnd = 'Set both start and end, or leave both empty.';
  } else if (form.scheduledStart && form.scheduledEnd &&
      new Date(form.scheduledEnd) <= new Date(form.scheduledStart)) {
    errs.scheduledEnd = 'End must be after start.';
  }
  if (form.targetGrades.length === 0) errs.targetGrades = 'Choose at least one grade.';
  if (form.targetSections.length === 0) errs.targetSections = 'Choose at least one section.';
  if (form.questions.length === 0) errs.questions = 'Add at least one question.';
  return errs;
}

function toggleValue(list: string[], value: string): string[] {
  return list.includes(value) ? list.filter((v) => v !== value) : [...list, value];
}

export default function CreateExamSection() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const editId = searchParams.get('edit');
  const { user } = useAuth();
  const { activeCourse, teacherId: ctxTeacherId } = useOutletContext<ExamEntryOutletContext>();
  const teacherId = ctxTeacherId || user?.id || '';

  const [form, setForm] = useState<FormData>(EMPTY_FORM);
  const [originalQuestionIds, setOriginalQuestionIds] = useState<string[]>([]);
  const [editable, setEditable] = useState(true);
  const [loadingEdit, setLoadingEdit] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [questionErrors, setQuestionErrors] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  useEffect(() => {
    if (!editId || !teacherId) return;
    setLoadingEdit(true);
    void (async () => {
      try {
        const exam = await apiJson<ApiExam>(`/exams/${editId}`);
        const questions = await apiJson<ApiQuestion[]>(`/exams/${editId}/questions`);
        setEditable(exam.status === 'draft');
        setOriginalQuestionIds(questions.map((q) => q.id));
        setForm({
          title: exam.title,
          durationMinutes: String(exam.duration_minutes),
          scheduledStart: toLocalInput(exam.scheduled_start),
          scheduledEnd: toLocalInput(exam.scheduled_end),
          targetGrades: exam.target_grades ?? [],
          targetSections: exam.target_sections ?? [],
          questions: questions.map((q) => ({
            id: q.id,
            prompt: q.prompt,
            options: [q.options[0] ?? '', q.options[1] ?? '', q.options[2] ?? '', q.options[3] ?? ''],
            correctOption: (Math.min(q.correct_option, 3) as 0 | 1 | 2 | 3),
            points: q.points,
          })),
        });
      } catch (err) {
        setNotice(err instanceof Error ? err.message : 'Could not load this exam.');
      } finally {
        setLoadingEdit(false);
      }
    })();
  }, [editId, teacherId]);

  function updateField<K extends keyof FormData>(key: K, value: FormData[K]) {
    setForm((f) => ({ ...f, [key]: value }));
    setErrors((e) => ({ ...e, [key]: '' }));
  }

  function addQuestion() {
    setForm((f) => ({ ...f, questions: [...f.questions, blankQuestion()] }));
    setErrors((e) => ({ ...e, questions: '' }));
  }

  function addQuestionAfter(idx: number) {
    setForm((f) => {
      const next = [...f.questions];
      next.splice(idx + 1, 0, blankQuestion());
      return { ...f, questions: next };
    });
    setErrors((e) => ({ ...e, questions: '' }));
  }

  function removeQuestion(id: string) {
    setForm((f) => ({ ...f, questions: f.questions.filter((q) => q.id !== id) }));
    setQuestionErrors((e) => { const n = { ...e }; delete n[id]; return n; });
  }

  function updateQuestion(id: string, patch: Partial<FormQuestion>) {
    setForm((f) => ({ ...f, questions: f.questions.map((q) => q.id === id ? { ...q, ...patch } : q) }));
    setQuestionErrors((e) => ({ ...e, [id]: '' }));
  }

  function updateOption(id: string, idx: 0 | 1 | 2 | 3, value: string) {
    setForm((f) => ({
      ...f,
      questions: f.questions.map((q) => {
        if (q.id !== id) return q;
        const opts = [...q.options] as [string, string, string, string];
        opts[idx] = value;
        return { ...q, options: opts };
      }),
    }));
    setQuestionErrors((e) => ({ ...e, [id]: '' }));
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setNotice(null);
    if (!teacherId) { setNotice('You must be signed in.'); return; }
    if (!activeCourse) { setNotice('No active course.'); return; }
    if (!editable) { setNotice('This exam can no longer be edited here.'); return; }

    const errs = validateForm(form);
    const qErrs: Record<string, string> = {};
    form.questions.forEach((q) => {
      const err = validateQuestion(q);
      if (err) qErrs[q.id] = err;
    });
    if (Object.keys(errs).length > 0 || Object.keys(qErrs).length > 0) {
      setErrors(errs);
      setQuestionErrors(qErrs);
      return;
    }

    setSaving(true);
    try {
      const payloadQuestions = form.questions.map((q, i) => ({
        order: i + 1,
        prompt: q.prompt.trim(),
        options: q.options.map((o) => o.trim()),
        correct_option: q.correctOption,
        points: q.points,
      }));

      let examId = editId;
      if (editId) {
        await apiJson(`/exams/${editId}`, {
          method: 'PATCH',
          body: JSON.stringify({
            title: form.title.trim(),
            duration_minutes: parseInt(form.durationMinutes, 10),
            target_grades: form.targetGrades,
            target_sections: form.targetSections,
          }),
        });
        const keptIds = new Set(
          form.questions
            .filter((q) => !q.id.startsWith('nq-'))
            .map((q) => q.id),
        );
        // Delete questions removed from the form.
        for (const oldId of originalQuestionIds) {
          if (!keptIds.has(oldId)) {
            await apiJson(`/exams/${editId}/questions/${oldId}`, { method: 'DELETE' });
          }
        }
        // Update existing questions and create new ones.
        for (let i = 0; i < form.questions.length; i++) {
          const q = form.questions[i];
          if (q.id.startsWith('nq-')) {
            await apiJson(`/exams/${editId}/questions`, {
              method: 'POST',
              body: JSON.stringify(payloadQuestions[i]),
            });
          } else {
            await apiJson(`/exams/${editId}/questions/${q.id}`, {
              method: 'PATCH',
              body: JSON.stringify(payloadQuestions[i]),
            });
          }
        }
        examId = editId;
      } else {
        const created = await apiJson<ApiExam>('/exams', {
          method: 'POST',
          body: JSON.stringify({
            course_id: activeCourse.id,
            title: form.title.trim(),
            duration_minutes: parseInt(form.durationMinutes, 10),
            target_grades: form.targetGrades,
            target_sections: form.targetSections,
          }),
        });
        examId = created.id;
        for (const q of payloadQuestions) {
          await apiJson(`/exams/${examId}/questions`, {
            method: 'POST',
            body: JSON.stringify(q),
          });
        }
      }

      if (examId && form.scheduledStart && form.scheduledEnd) {
        await apiJson(`/exams/${examId}/schedule`, {
          method: 'POST',
          body: JSON.stringify({
            scheduled_start: toIso(form.scheduledStart),
            scheduled_end: toIso(form.scheduledEnd),
          }),
        });
        setNotice('Exam saved and submitted for SuperAdmin review.');
      } else {
        setNotice('Exam saved as a draft in your bank.');
      }

      setForm(EMPTY_FORM);
      setOriginalQuestionIds([]);
      setTimeout(() => {
        setNotice(null);
        navigate('/exam-entry/bank');
      }, 900);
    } catch (err) {
      setNotice(err instanceof Error ? err.message : 'Could not save the exam.');
    } finally {
      setSaving(false);
    }
  }

  function cancelEdit() {
    setForm(EMPTY_FORM);
    setErrors({});
    setQuestionErrors({});
    navigate('/exam-entry/bank');
  }

  const totalPoints = form.questions.reduce(
    (sum, q) => sum + (Number.isFinite(q.points) ? q.points : 0),
    0,
  );

  return (
    <div className="ee-section">
      <div className="ee-section-head">
        <h2>{editId ? 'Edit Exam' : 'Create New Exam'}</h2>
        <div className="ee-head-actions">
          <span className="ee-badge ee-badge--live">{activeCourse.title}</span>
        </div>
      </div>

      {notice && <div className="ee-note" role="status">{notice}</div>}
      {loadingEdit && <div className="ee-note">Loading exam…</div>}

      <Card className="ee-card-compact">
        <form className="ee-form ee-form--compact" onSubmit={handleSubmit} noValidate>
          <div className="form-field">
            <label htmlFor="ex-title">Exam title</label>
            <input id="ex-title" className="form-input" value={form.title}
              onChange={(e) => updateField('title', e.target.value)}
              aria-invalid={errors.title ? true : undefined} />
            {errors.title && <div className="form-error" role="alert">{errors.title}</div>}
          </div>

          <div className="ee-grid-2">
            <div className="form-field">
              <label htmlFor="ex-duration">Duration (min)</label>
              <input id="ex-duration" type="number" min={1} max={600} className="form-input"
                value={form.durationMinutes}
                onChange={(e) => updateField('durationMinutes', e.target.value)}
                aria-invalid={errors.durationMinutes ? true : undefined} />
              {errors.durationMinutes && <div className="form-error" role="alert">{errors.durationMinutes}</div>}
            </div>

            <div className="form-field">
              <label htmlFor="ex-start">Start (optional)</label>
              <input id="ex-start" type="datetime-local" className="form-input"
                value={form.scheduledStart}
                onChange={(e) => updateField('scheduledStart', e.target.value)} />
            </div>

            <div className="form-field">
              <label htmlFor="ex-end">End (optional)</label>
              <input id="ex-end" type="datetime-local" className="form-input"
                value={form.scheduledEnd}
                onChange={(e) => updateField('scheduledEnd', e.target.value)}
                aria-invalid={errors.scheduledEnd ? true : undefined} />
              {errors.scheduledEnd && <div className="form-error" role="alert">{errors.scheduledEnd}</div>}
            </div>
          </div>
          <div className="ee-inline-hint">
            Set both start and end to submit the exam for SuperAdmin review. An exam never starts on its own.
          </div>

          <div className="form-field">
            <span className="ee-field-label">Who takes this exam? Grades</span>
            <div className="ee-checkbox-row" role="group" aria-label="Target grades">
              {GRADES.map((g) => (
                <label key={g} className="ee-checkbox">
                  <input
                    type="checkbox"
                    checked={form.targetGrades.includes(g)}
                    onChange={() => updateField('targetGrades', toggleValue(form.targetGrades, g))}
                  />
                  <span>{g}</span>
                </label>
              ))}
            </div>
            {errors.targetGrades && <div className="form-error" role="alert">{errors.targetGrades}</div>}
          </div>

          <div className="form-field">
            <span className="ee-field-label">Sections</span>
            <div className="ee-checkbox-row" role="group" aria-label="Target sections">
              {SECTIONS.map((s) => (
                <label key={s} className="ee-checkbox">
                  <input
                    type="checkbox"
                    checked={form.targetSections.includes(s)}
                    onChange={() => updateField('targetSections', toggleValue(form.targetSections, s))}
                  />
                  <span>Section {s}</span>
                </label>
              ))}
            </div>
            {errors.targetSections && <div className="form-error" role="alert">{errors.targetSections}</div>}
          </div>

          <div className="ee-section-head">
            <h2 style={{ fontSize: 15 }}>
              Questions ({form.questions.length}) — {totalPoints} pts
              <span className="ee-inline-hint">Use <code>$…$</code> for math</span>
            </h2>
            <Button type="button" variant="outline" size="sm" onClick={addQuestion}>
              <span aria-hidden>+</span> Add
            </Button>
          </div>

          {errors.questions && <div className="form-error" role="alert">{errors.questions}</div>}

          {form.questions.map((q, idx) => (
            <Fragment key={q.id}>
              <div className="ee-question ee-question--compact">
                <div className="ee-question-head">
                  <span className="ee-question-num">Q{idx + 1}</span>
                  <div className="ee-question-meta">
                    <label htmlFor={`${q.id}-points`} className="ee-points-inline">
                      <span>Pts</span>
                      <input id={`${q.id}-points`} type="number" min={1} max={100}
                        className="form-input" value={q.points}
                        onChange={(e) => updateQuestion(q.id, {
                          points: parseInt(e.target.value || '0', 10),
                        })} />
                    </label>
                    <Button type="button" variant="ghost" size="sm"
                      onClick={() => removeQuestion(q.id)}
                      aria-label={`Remove question ${idx + 1}`}
                      title="Remove">
                      ✕
                    </Button>
                  </div>
                </div>

                <textarea id={`${q.id}-prompt`} className="form-input" rows={2}
                  value={q.prompt}
                  onChange={(e) => updateQuestion(q.id, { prompt: e.target.value })}
                  placeholder="Prompt — e.g. Solve $x^2 - 5x + 6 = 0$"
                  aria-label={`Question ${idx + 1} prompt`} />

                {q.prompt && (
                  <div className="ee-inline-hint">
                    Preview: <MathText text={q.prompt} />
                  </div>
                )}

                <div className="ee-options">
                  {(['A', 'B', 'C', 'D'] as const).map((letter, i) => (
                    <div key={letter} className="ee-option-row">
                      <input type="radio" name={`${q.id}-correct`} id={`${q.id}-correct-${i}`}
                        checked={q.correctOption === i}
                        onChange={() => updateQuestion(q.id, { correctOption: i as 0 | 1 | 2 | 3 })}
                        aria-label={`Mark option ${letter} as correct`} />
                      <input id={`${q.id}-opt-${i}`} className="form-input"
                        placeholder={`Option ${letter}`} value={q.options[i]}
                        onChange={(e) => updateOption(q.id, i as 0 | 1 | 2 | 3, e.target.value)} />
                    </div>
                  ))}
                </div>

                {questionErrors[q.id] && <div className="form-error" role="alert">{questionErrors[q.id]}</div>}
              </div>
              <button
                type="button"
                className="ee-add-q-inline"
                onClick={() => addQuestionAfter(idx)}
                aria-label={`Insert a question after question ${idx + 1}`}
              >
                + Add question
              </button>
            </Fragment>
          ))}

          <div className="ee-actions-row">
            <Button type="button" variant="ghost" onClick={cancelEdit}>Cancel</Button>
            <Button type="submit" disabled={saving || !editable}>
              {saving ? 'Saving…' : editId ? 'Save Changes' : 'Save Exam'}
            </Button>
          </div>
        </form>
      </Card>
    </div>
  );
}
