import { useEffect, useState } from 'react';
import { useOutletContext } from 'react-router-dom';
import { Card } from '../../components/ui/Card';
import {
  loadAllExams,
  type TeacherExam,
} from '../../data/examEntry';
import type { ExamEntryOutletContext } from '../ExamEntryPage';

export default function StudentsResultSection() {
  const { activeCourse, teacherId } = useOutletContext<ExamEntryOutletContext>();
  const [exams, setExams] = useState<TeacherExam[]>([]);
  const [selectedId, setSelectedId] = useState<string>('');

  useEffect(() => {
    const list = loadAllExams().filter(
      (e) => e.teacherId === teacherId && e.courseId === activeCourse.id,
    );
    setExams(list);
    setSelectedId(list.length > 0 ? list[0].id : '');
  }, [teacherId, activeCourse.id]);

  return (
    <div className="ee-section">
      <div className="ee-section-head">
        <h2>Student Results — {activeCourse.title}</h2>
      </div>

      {exams.length === 0 ? (
        <Card>
          <p className="ee-empty">
            No exams in {activeCourse.title} yet. Create one from
            &ldquo;Create New Exam&rdquo; to see results here.
          </p>
        </Card>
      ) : (
        <>
          <Card>
            <div className="sr-filter">
              <label htmlFor="sr-exam">Select exam</label>
              <select id="sr-exam" className="form-input" value={selectedId}
                onChange={(e) => setSelectedId(e.target.value)}>
                {exams.map((ex) => (
                  <option key={ex.id} value={ex.id}>{ex.title}</option>
                ))}
              </select>
            </div>
          </Card>

          <Card>
            <p className="ee-empty">No results yet for this exam.</p>
          </Card>
        </>
      )}
    </div>
  );
}
