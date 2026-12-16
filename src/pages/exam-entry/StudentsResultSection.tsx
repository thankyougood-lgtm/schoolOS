import { useState } from 'react';
import { Card } from '../../components/ui/Card';
import { useAuth } from '../../lib/useAuth';
import {
  loadExamsForTeacher,
  generateMockStudents,
  summarizeStudents,
} from '../../data/examEntry';

export default function StudentsResultSection() {
  const { user } = useAuth();
  const teacherId = user?.id ?? '';
  const exams = teacherId ? loadExamsForTeacher(teacherId) : [];
  const [selectedId, setSelectedId] = useState<string>(
    exams.length > 0 ? exams[0].id : '',
  );

  const selectedExam = exams.find((e) => e.id === selectedId);
  const students = selectedExam ? generateMockStudents(selectedExam) : [];
  const stats = selectedExam ? summarizeStudents(students) : null;

  return (
    <div className="ee-section">
      <div className="ee-section-head">
        <h2>Student Results</h2>
      </div>

      {exams.length === 0 ? (
        <Card>
          <p className="ee-empty">
            You haven&rsquo;t created any exams yet. Create one from
            &ldquo;Create New Exam&rdquo; to see results here.
          </p>
        </Card>
      ) : (
        <>
          <Card>
            <div className="sr-filter">
              <label htmlFor="sr-exam">Select exam</label>
              <select
                id="sr-exam"
                className="form-input"
                value={selectedId}
                onChange={(e) => setSelectedId(e.target.value)}
              >
                {exams.map((ex) => (
                  <option key={ex.id} value={ex.id}>
                    {ex.title} — {ex.course}
                  </option>
                ))}
              </select>
            </div>
          </Card>

          {selectedExam && stats && (
            <>
              <div className="sr-stats">
                <Card>
                  <div className="sr-stat-label">Total students</div>
                  <div className="sr-stat-value">{stats.total}</div>
                </Card>
                <Card>
                  <div className="sr-stat-label">Submitted</div>
                  <div className="sr-stat-value">
                    {stats.submitted}
                    <span className="sr-stat-unit">
                      / {stats.total}
                    </span>
                  </div>
                </Card>
                <Card>
                  <div className="sr-stat-label">Average</div>
                  <div className="sr-stat-value">
                    {stats.avg !== null ? `${stats.avg}%` : '—'}
                  </div>
                </Card>
                <Card>
                  <div className="sr-stat-label">High / Low</div>
                  <div className="sr-stat-value">
                    {stats.high !== null && stats.low !== null
                      ? `${stats.high} / ${stats.low}`
                      : '—'}
                  </div>
                </Card>
              </div>

              <div className="ee-note">
                Showing mock results — backend integration pending.
              </div>

              <Card>
                <div className="ee-table-wrap">
                  <table className="ee-table">
                    <thead>
                      <tr>
                        <th>Student ID</th>
                        <th>Student</th>
                        <th>Status</th>
                        <th>Mark</th>
                      </tr>
                    </thead>
                    <tbody>
                      {students.map((s) => (
                        <tr key={s.studentId}>
                          <td style={{ fontFamily: 'var(--font-mono)' }}>
                            {s.studentId}
                          </td>
                          <td>{s.studentName}</td>
                          <td>
                            <span className={`ee-badge ee-badge--${s.status}`}>
                              {s.status.replace('_', ' ')}
                            </span>
                          </td>
                          <td>
                            {s.mark !== null ? (
                              <strong>{s.mark}%</strong>
                            ) : (
                              <span style={{ color: 'var(--text-muted)' }}>
                                —
                              </span>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </Card>
            </>
          )}
        </>
      )}
    </div>
  );
}
