import { Card } from '../../components/ui/Card';
import { MOCK_STUDENTS } from '../../data/superAdmin';

export default function StudentsSection() {
  return (
    <div className="sa-section">
      <div className="sa-section-head">
        <h2>All Students</h2>
      </div>

      <div className="sa-note">
        Showing mock students — backend integration pending.
      </div>

      <Card>
        <div className="sa-table-wrap">
          <table className="sa-table">
            <thead>
              <tr>
                <th>ID</th>
                <th>Name</th>
                <th>Email</th>
                <th>Grade</th>
                <th>Attendance</th>
                <th>Exams taken</th>
              </tr>
            </thead>
            <tbody>
              {MOCK_STUDENTS.map((s) => (
                <tr key={s.id}>
                  <td style={{ fontFamily: 'var(--font-mono)' }}>{s.id}</td>
                  <td>{s.name}</td>
                  <td>{s.email}</td>
                  <td>{s.grade}</td>
                  <td>
                    <span
                      className={`sa-badge ${
                        s.attendancePercent >= 90
                          ? 'sa-badge--resolved'
                          : s.attendancePercent >= 75
                          ? 'sa-badge--scheduled'
                          : 'sa-badge--ended'
                      }`}
                    >
                      {s.attendancePercent}%
                    </span>
                  </td>
                  <td>{s.examsTaken}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>
    </div>
  );
}
