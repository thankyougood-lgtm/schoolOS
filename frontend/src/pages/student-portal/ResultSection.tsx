import { Fragment, useState } from 'react';
import { useFetch } from '../../lib/api';
import { mockResults, type StudentResult } from '../../data/studentPortal';
import { Card } from '../../components/ui/Card';
import { Button } from '../../components/ui/Button';

export default function ResultSection() {
  const { data, source, loading, retry } = useFetch<StudentResult[]>(
    '/api/student/results',
    mockResults,
  );
  const [openId, setOpenId] = useState<string | null>(null);

  if (loading || !data) {
    return <div className="sp-loading">Loading results…</div>;
  }

  return (
    <div className="sp-section">
      <div className="sp-section-head">
        <h2>Result</h2>
        <div className="sp-head-actions">
          {source === 'fallback' && (
            <Button variant="ghost" size="sm" onClick={retry}>
              Retry
            </Button>
          )}
        </div>
      </div>

      {source === 'fallback' && (
        <div className="sp-note">
          Showing sample data — backend not connected yet.
        </div>
      )}

      {data.length === 0 ? (
        <Card>
          <p className="sp-empty">No published results yet.</p>
        </Card>
      ) : (
        <Card>
          <div className="sp-table-wrap">
            <table className="sp-table">
              <thead>
                <tr>
                  <th>Exam</th>
                  <th>Score</th>
                  <th>Grade</th>
                  <th>Published</th>
                  <th></th>
                </tr>
              </thead>
              <tbody>
                {data.map((r) => (
                  <Fragment key={r.id}>
                    <tr>
                      <td>{r.examTitle}</td>
                      <td>
                        {r.score} / {r.total}
                      </td>
                      <td>
                        <span className="sp-badge sp-badge--approved">
                          {r.grade}
                        </span>
                      </td>
                      <td>{new Date(r.publishedAt).toLocaleDateString()}</td>
                      <td>
                        <div className="sp-row-actions">
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() =>
                              setOpenId(openId === r.id ? null : r.id)
                            }
                          >
                            {openId === r.id ? 'Hide' : 'View'}
                          </Button>
                        </div>
                      </td>
                    </tr>
                    {openId === r.id && (
                      <tr>
                        <td colSpan={5}>
                          <div className="sp-note">
                            Per-question breakdown coming from the backend.
                            Showing summary for {r.examTitle}.
                          </div>
                        </td>
                      </tr>
                    )}
                  </Fragment>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}
    </div>
  );
}
