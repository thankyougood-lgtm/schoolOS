import { useEffect, useState, type ChangeEvent, type FormEvent } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { Card } from '../../components/ui/Card';
import { Button } from '../../components/ui/Button';
import { Icon } from '../../components/ui/Icon';
import { MathText } from '../../components/ui/MathText';
import { SymbolPalette } from '../../components/ui/SymbolPalette';
import { useAuth } from '../../lib/useAuth';
import {
  COURSES,
  loadAllExams,
  saveAllExams,
  newExamId,
  type Question,
  type TeacherExam,
} from '../../data/examEntry';

interface FormQuestion {
  id: string;
  prompt: string;
  options: [string, string, string, string];
  correctOption: 0 | 1 | 2 | 3;
  points: number;
  imageBase64?: string;
  previewing?: boolean;
}

interface FormData {
  title: string;
  course: string;
  description: string;
  durationMinutes: string;
  scheduledStart: string;
  scheduledEnd: string;
  questions: FormQuestion[];
}

const EMPTY_FORM: FormData = {
  title: '',
  course: '',
  description: '',
  durationMinutes: '60',
  scheduledStart: '',
  scheduledEnd: '',
  questions: [],
};

const MAX_IMAGE_BYTES = 1_000_000;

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

function validateQuestion(q: FormQuestion): string | null {
  if (q.prompt.trim().length < 5)
    return 'Question prompt must be at least 5 characters.';
  if (q.options.some((o) => o.trim().length === 0))
    return 'All 4 options are required.';
  if (!Number.isFinite(q.points) || q.points < 1 || q.points > 100)
    return 'Points must be between 1 and 100.';
  return null;
}

function validateForm(form: FormData): Record<string, string> {
  const errs: Record<string, string> = {};
  if (form.title.trim().length < 2)
    errs.title = 'Title must be at least 2 characters.';
  if (!form.course) errs.course = 'Select a course.';
  const dur = parseInt(form.durationMinutes, 10);
  if (!Number.isFinite(dur) || dur < 1 || dur > 300)
    errs.durationMinutes = 'Duration must be 1–300 minutes.';
  if (form.scheduledStart && form.scheduledEnd) {
    if (new Date(form.scheduledEnd) <= new Date(form.scheduledStart)) {
      errs.scheduledEnd = 'End must be after start.';
    }
  }
  if (form.questions.length === 0)
    errs.questions = 'Add at least one question.';
  return errs;
}

export default function CreateExamSection() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const editId = searchParams.get('edit');
  const { user } = useAuth();
  const teacherId = user?.id ?? '';

  const [form, setForm] = useState<FormData>(EMPTY_FORM);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [questionErrors, setQuestionErrors] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  useEffect(() => {
    if (!editId || !teacherId) return;
    const found = loadAllExams().find(
      (e) => e.id === editId && e.teacherId === teacherId,
    );
    if (!found) return;
    setForm({
      title: found.title,
      course: found.course,
      description: found.description,
      durationMinutes: String(found.durationMinutes),
      scheduledStart: found.scheduledStart,
      scheduledEnd: found.scheduledEnd,
      questions: found.questions.map((q) => ({
        id: q.id,
        prompt: q.prompt,
        options: [...q.options] as [string, string, string, string],
        correctOption: q.correctOption,
        points: q.points,
        imageBase64: q.imageBase64,
      })),
    });
  }, [editId, teacherId]);

  function updateField<K extends keyof FormData>(key: K, value: FormData[K]) {
    setForm((f) => ({ ...f, [key]: value }));
    setErrors((e) => ({ ...e, [key]: '' }));
  }

  function addQuestion() {
    setForm((f) => ({ ...f, questions: [...f.questions, blankQuestion()] }));
    setErrors((e) => ({ ...e, questions: '' }));
  }

  function removeQuestion(id: string) {
    setForm((f) => ({
      ...f,
      questions: f.questions.filter((q) => q.id !== id),
    }));
    setQuestionErrors((e) => {
      const next = { ...e };
      delete next[id];
      return next;
    });
  }

  function updateQuestion(id: string, patch: Partial<FormQuestion>) {
    setForm((f) => ({
      ...f,
      questions: f.questions.map((q) =>
        q.id === id ? { ...q, ...patch } : q,
      ),
    }));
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

  function handleImageUpload(id: string, e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      setQuestionErrors((prev) => ({
        ...prev,
        [id]: 'Only image files are allowed.',
      }));
      return;
    }
    if (file.size > MAX_IMAGE_BYTES) {
      setQuestionErrors((prev) => ({
        ...prev,
        [id]: 'Image must be 1 MB or smaller.',
      }));
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      updateQuestion(id, { imageBase64: String(reader.result) });
    };
    reader.readAsDataURL(file);
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setNotice(null);

    if (!teacherId) {
      setNotice('You must be signed in.');
      return;
    }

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

    const all = loadAllExams();

    // Verify ownership on edit
    if (editId) {
      const found = all.find((e) => e.id === editId);
      if (!found || found.teacherId !== teacherId) {
        setNotice('This exam is not yours to edit.');
        return;
      }
    }

    setSaving(true);
    try {
      // TODO: POST /api/teacher/exams — replace with backend call.
      await new Promise((r) => setTimeout(r, 400));

      const now = new Date().toISOString();
      const questions: Question[] = form.questions.map((q, i) => ({
        id: q.id.startsWith('nq-') ? `Q-${Date.now()}-${i + 1}` : q.id,
        order: i + 1,
        prompt: q.prompt.trim(),
        options: q.options.map((o) => o.trim()) as [string, string, string, string],
        correctOption: q.correctOption,
        points: q.points,
        imageBase64: q.imageBase64,
      }));

      let next: TeacherExam[];

      if (editId) {
        next = all.map((ex) =>
          ex.id === editId
            ? {
                ...ex,
                title: form.title.trim(),
                course: form.course,
                description: form.description.trim(),
                durationMinutes: parseInt(form.durationMinutes, 10),
                scheduledStart: form.scheduledStart,
                scheduledEnd: form.scheduledEnd,
                questions,
                updatedAt: now,
              }
            : ex,
        );
        saveAllExams(next);
        setNotice('Exam updated and saved to your bank.');
      } else {
        const created: TeacherExam = {
          id: newExamId(),
          teacherId,
          title: form.title.trim(),
          course: form.course,
          description: form.description.trim(),
          durationMinutes: parseInt(form.durationMinutes, 10),
          scheduledStart: form.scheduledStart,
          scheduledEnd: form.scheduledEnd,
          status: 'draft',
          questions,
          createdAt: now,
          updatedAt: now,
        };
        next = [created, ...all];
        saveAllExams(next);
        setNotice(`Exam "${created.title}" saved to your bank.`);
      }

      setForm(EMPTY_FORM);
      setTimeout(() => {
        setNotice(null);
        navigate('/exam-entry/bank');
      }, 1200);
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
      </div>

      {notice && (
        <div className="ee-note" role="status">
          {notice}
        </div>
      )}

      <Card className="ee-card-compact">
        <form className="ee-form ee-form--compact" onSubmit={handleSubmit} noValidate>
          <div className="form-field">
            <label htmlFor="ex-title">Exam title</label>
            <input
              id="ex-title"
              className="form-input"
              value={form.title}
              onChange={(e) => updateField('title', e.target.value)}
              aria-invalid={errors.title ? true : undefined}
            />
            {errors.title && (
              <div className="form-error" role="alert">
                {errors.title}
              </div>
            )}
          </div>

          <div className="ee-grid-2">
            <div className="form-field">
              <label htmlFor="ex-course">Course</label>
              <select
                id="ex-course"
                className="form-input"
                value={form.course}
                onChange={(e) => updateField('course', e.target.value)}
                aria-invalid={errors.course ? true : undefined}
              >
                <option value="">Select course…</option>
                {COURSES.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
              {errors.course && (
                <div className="form-error" role="alert">
                  {errors.course}
                </div>
              )}
            </div>

            <div className="form-field">
              <label htmlFor="ex-duration">Duration (min)</label>
              <input
                id="ex-duration"
                type="number"
                min={1}
                max={300}
                className="form-input"
                value={form.durationMinutes}
                onChange={(e) => updateField('durationMinutes', e.target.value)}
                aria-invalid={errors.durationMinutes ? true : undefined}
              />
              {errors.durationMinutes && (
                <div className="form-error" role="alert">
                  {errors.durationMinutes}
                </div>
              )}
            </div>

            <div className="form-field">
              <label htmlFor="ex-start">Start (optional)</label>
              <input
                id="ex-start"
                type="datetime-local"
                className="form-input"
                value={form.scheduledStart}
                onChange={(e) => updateField('scheduledStart', e.target.value)}
              />
            </div>

            <div className="form-field">
              <label htmlFor="ex-end">End (optional)</label>
              <input
                id="ex-end"
                type="datetime-local"
                className="form-input"
                value={form.scheduledEnd}
                onChange={(e) => updateField('scheduledEnd', e.target.value)}
                aria-invalid={errors.scheduledEnd ? true : undefined}
              />
              {errors.scheduledEnd && (
                <div className="form-error" role="alert">
                  {errors.scheduledEnd}
                </div>
              )}
            </div>
          </div>

          <div className="form-field">
            <label htmlFor="ex-desc">Description (optional)</label>
            <input
              id="ex-desc"
              className="form-input"
              value={form.description}
              onChange={(e) => updateField('description', e.target.value)}
            />
          </div>

          <div className="ee-section-head">
            <h2 style={{ fontSize: 15 }}>
              Questions ({form.questions.length}) — {totalPoints} pts
              <span className="ee-inline-hint">
                Use <code>$…$</code> for math
              </span>
            </h2>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={addQuestion}
            >
              <span aria-hidden>+</span> Add
            </Button>
          </div>

          {errors.questions && (
            <div className="form-error" role="alert">
              {errors.questions}
            </div>
          )}

          {form.questions.map((q, idx) => (
            <div key={q.id} className="ee-question ee-question--compact">
              <div className="ee-question-head">
                <span className="ee-question-num">Q{idx + 1}</span>
                <div className="ee-question-meta">
                  <label
                    htmlFor={`${q.id}-points`}
                    className="ee-points-inline"
                  >
                    <span>Pts</span>
                    <input
                      id={`${q.id}-points`}
                      type="number"
                      min={1}
                      max={100}
                      className="form-input"
                      value={q.points}
                      onChange={(e) =>
                        updateQuestion(q.id, {
                          points: parseInt(e.target.value || '0', 10),
                        })
                      }
                    />
                  </label>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() =>
                      updateQuestion(q.id, { previewing: !q.previewing })
                    }
                    aria-label={q.previewing ? 'Edit question' : 'Preview question'}
                    title={q.previewing ? 'Edit' : 'Preview'}
                  >
                    <Icon name="eye" />
                  </Button>
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={() => removeQuestion(q.id)}
                    aria-label={`Remove question ${idx + 1}`}
                    title="Remove"
                  >
                    ✕
                  </Button>
                </div>
              </div>

              {q.previewing ? (
                <div className="ee-preview">
                  <div className="ee-preview__prompt">
                    <MathText text={q.prompt || '(empty prompt)'} />
                  </div>
                  {q.imageBase64 && (
                    <img
                      src={q.imageBase64}
                      alt="Question diagram"
                      className="ee-preview__img"
                    />
                  )}
                  <ul className="ee-preview__opts">
                    {q.options.map((opt, i) => (
                      <li
                        key={i}
                        className={q.correctOption === i ? 'is-correct' : ''}
                      >
                        <span className="ee-preview__letter">
                          {String.fromCharCode(65 + i)}.
                        </span>
                        <MathText text={opt || '(empty)'} />
                        {q.correctOption === i && (
                          <span className="ee-preview__mark" aria-hidden>
                            ✓
                          </span>
                        )}
                      </li>
                    ))}
                  </ul>
                </div>
              ) : (
                <>
                  <textarea
                    id={`${q.id}-prompt`}
                    className="form-input"
                    rows={2}
                    value={q.prompt}
                    onChange={(e) =>
                      updateQuestion(q.id, { prompt: e.target.value })
                    }
                    placeholder="Prompt — e.g. Solve $x^2 - 5x + 6 = 0$"
                    aria-label={`Question ${idx + 1} prompt`}
                  />

                  <div className="ee-prompt-tools">
                    <SymbolPalette />

                    <input
                      id={`${q.id}-img`}
                      type="file"
                      accept="image/*"
                      onChange={(e) => handleImageUpload(q.id, e)}
                      className="sr-only"
                    />
                    <label
                      htmlFor={`${q.id}-img`}
                      className="btn btn--outline btn--sm ee-img-btn"
                    >
                      <Icon name="image" />
                      {q.imageBase64 ? 'Replace' : 'Image'}
                    </label>

                    {q.imageBase64 && (
                      <div className="ee-image-thumb">
                        <img
                          src={q.imageBase64}
                          alt="Question diagram thumbnail"
                        />
                        <button
                          type="button"
                          className="ee-image-thumb__remove"
                          aria-label="Remove image"
                          onClick={() =>
                            updateQuestion(q.id, { imageBase64: undefined })
                          }
                        >
                          ✕
                        </button>
                      </div>
                    )}
                  </div>

                  <div className="ee-options">
                    {(['A', 'B', 'C', 'D'] as const).map((letter, i) => (
                      <div key={letter} className="ee-option-row">
                        <input
                          type="radio"
                          name={`${q.id}-correct`}
                          id={`${q.id}-correct-${i}`}
                          checked={q.correctOption === i}
                          onChange={() =>
                            updateQuestion(q.id, {
                              correctOption: i as 0 | 1 | 2 | 3,
                            })
                          }
                          aria-label={`Mark option ${letter} as correct`}
                        />
                        <input
                          id={`${q.id}-opt-${i}`}
                          className="form-input"
                          placeholder={`Option ${letter}`}
                          value={q.options[i]}
                          onChange={(e) =>
                            updateOption(
                              q.id,
                              i as 0 | 1 | 2 | 3,
                              e.target.value,
                            )
                          }
                        />
                      </div>
                    ))}
                  </div>
                </>
              )}

              {questionErrors[q.id] && (
                <div className="form-error" role="alert">
                  {questionErrors[q.id]}
                </div>
              )}
            </div>
          ))}

          <div className="ee-actions-row">
            <Button type="button" variant="ghost" onClick={cancelEdit}>
              Cancel
            </Button>
            <Button type="submit" disabled={saving}>
              {saving ? 'Saving…' : editId ? 'Save Changes' : 'Save Exam'}
            </Button>
          </div>
        </form>
      </Card>
    </div>
  );
}
