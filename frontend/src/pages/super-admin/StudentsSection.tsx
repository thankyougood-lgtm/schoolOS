import { Card } from '../../components/ui/Card';
import { loadAllUsers } from '../../data/auth';

export default function StudentsSection() {
  const students = loadAllUsers().filter((u) => u.role === 'student');

  return (
    <div className="sa-section">
      <div className="sa-section-head">
        <h2>All Students</h2>
      </div>

      {students.length === 0 ? (
        <Card>
          <p className="sa-empty">No students yet.</p>
        </Card>
      ) : (
        <Card>
          <div className="sa-table-wrap">
            <table className="sa-table">
              <thead>
                <tr>
                  <th>ID</th>
                  <th>Name</th>
                  <th>Email</th>
                  <th>Grade</th>
                </tr>
              </thead>
              <tbody>
                {students.map((s) => (
                  <tr key={s.id}>
                    <td style={{ fontFamily: 'var(--font-mono)' }}>{s.id}</td>
                    <td>{s.name}</td>
                    <td>{s.email}</td>
                    <td>{s.grade ?? '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}
    </div>
  );
}
