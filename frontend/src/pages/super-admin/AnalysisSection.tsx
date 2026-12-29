import { useState } from 'react';
import { Card } from '../../components/ui/Card';
import { loadAllExams } from '../../data/examEntry';

export default function AnalysisSection() {
  const exams = loadAllExams();
  const [selectedId, setSelectedId] = useState<string>(
    exams.length > 0 ? exams[0].id : '',
  );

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

          <Card>
            <p className="sa-empty">No results to analyze yet.</p>
          </Card>
        </>
      )}
    </div>
  );
}
