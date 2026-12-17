import { useState } from 'react';
import { Card } from '../../components/ui/Card';
import { loadAllExams } from '../../data/examEntry';
import { computeAnalysis } from '../../data/superAdmin';

export default function AnalysisSection() {
  const exams = loadAllExams();
  const [selectedId, setSelectedId] = useState<string>(
    exams.length > 0 ? exams[0].id : '',
  );
  const exam = exams.find((e) => e.id === selectedId);
  const stats = exam ? computeAnalysis(exam) : null;

  return (
    <div className="sa-section">
      <div className="sa-section-head">
        <h2>Analysis</h2>
      </div>

      {exams.length === 0 ? (
        <Card>
          <p className="sa-empty">
            No exams yet. Analysis will appear once teachers create exams.
          </p>
        </Card>
      ) : (
        <>
          <Card>
            <div className="sa-filter">
              <label htmlFor="an-exam">Select exam</label>
              <select
                id="an-exam"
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

          {stats && (
            <>
              <div className="sa-stats">
                <Card>
                  <div className="sa-stat-label">Submitted</div>
                  <div className="sa-stat-value">
                    {stats.submittedCount}
                    <span className="sa-stat-unit">/ {stats.totalCount}</span>
                  </div>
                </Card>
                <Card>
                  <div className="sa-stat-label">Average</div>
                  <div className="sa-stat-value">{stats.avgScore}%</div>
                </Card>
                <Card>
                  <div className="sa-stat-label">High / Low</div>
                  <div className="sa-stat-value">
                    {stats.highScore} / {stats.lowScore}
                  </div>
                </Card>
                <Card>
                  <div className="sa-stat-label">Avg time</div>
                  <div className="sa-stat-value">
                    {stats.avgTimeMinutes}
                    <span className="sa-stat-unit">min</span>
                  </div>
                </Card>
              </div>

              <Card>
                <h3 style={{ margin: '0 0 12px', fontSize: 14, fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.06em' }}>
                  Score distribution
                </h3>
                <div className="sa-dist">
                  {stats.distribution.map((d) => {
                    const max = Math.max(...stats.distribution.map((x) => x.count), 1);
                    return (
                      <div key={d.range} className="sa-dist-row">
                        <div className="sa-dist-label">{d.range}</div>
                        <div className="sa-dist-bar-wrap">
                          <div
                            className="sa-dist-bar"
                            style={{ width: `${(d.count / max) * 100}%` }}
                          />
                        </div>
                        <div className="sa-dist-count">{d.count}</div>
                      </div>
                    );
                  })}
                </div>
              </Card>

              <div className="sa-note">
                Showing mock analysis — backend integration pending.
              </div>
            </>
          )}
        </>
      )}
    </div>
  );
}
