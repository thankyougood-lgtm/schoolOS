import { Card } from '../../components/ui/Card';
import { loadAllExams } from '../../data/examEntry';
import { deriveCourses } from '../../data/superAdmin';

export default function CoursesSection() {
  const courses = deriveCourses(loadAllExams());

  return (
    <div className="sa-section">
      <div className="sa-section-head">
        <h2>All Courses</h2>
      </div>

      {courses.length === 0 ? (
        <Card>
          <p className="sa-empty">No courses yet.</p>
        </Card>
      ) : (
        <Card>
          <div className="sa-table-wrap">
            <table className="sa-table">
              <thead>
                <tr>
                  <th>Course</th>
                  <th>Teacher</th>
                  <th>Exams</th>
                  <th>Students</th>
                </tr>
              </thead>
              <tbody>
                {courses.map((c) => (
                  <tr key={c.id}>
                    <td>{c.title}</td>
                    <td>{c.teacherName}</td>
                    <td>{c.examCount}</td>
                    <td>{c.studentCount}</td>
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
