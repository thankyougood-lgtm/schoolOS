import { Navigate, Route, Routes } from 'react-router-dom';
import HomePage from '../pages/HomePage';
import StudentPortalPage from '../pages/StudentPortalPage';
import RegistrationSection from '../pages/student-portal/RegistrationSection';
import OnlineExamSection from '../pages/student-portal/OnlineExamSection';
import ResultSection from '../pages/student-portal/ResultSection';
import ProfileSection from '../pages/student-portal/ProfileSection';
import DisputeSection from '../pages/student-portal/DisputeSection';
import ExamEntryPage from '../pages/ExamEntryPage';
import CreateExamSection from '../pages/exam-entry/CreateExamSection';
import ExamBankSection from '../pages/exam-entry/ExamBankSection';
import StudentsResultSection from '../pages/exam-entry/StudentsResultSection';
import SuperAdminPage from '../pages/SuperAdminPage';
import ReleaseExamsSection from '../pages/super-admin/ReleaseExamsSection';
import CoursesSection from '../pages/super-admin/CoursesSection';
import StudentsSection from '../pages/super-admin/StudentsSection';
import DisputesSection from '../pages/super-admin/DisputesSection';
import AuditLogSection from '../pages/super-admin/AuditLogSection';
import AnalysisSection from '../pages/super-admin/AnalysisSection';
import SysAdminPage from '../pages/SysAdminPage';
import UsersSection from '../pages/sys-admin/UsersSection';
import ApprovalsSection from '../pages/sys-admin/ApprovalsSection';
import TeacherGroupsSection from '../pages/sys-admin/TeacherGroupsSection';
import PlatformPinSection from '../pages/sys-admin/PlatformPinSection';
import SettingsPage from '../pages/SettingsPage';
import AboutPage from '../pages/AboutPage';
import SignUpPage from '../pages/SignUpPage';
import { LoginGate } from '../components/auth/LoginGate';

export function AppRoutes() {
  return (
    <Routes>
      <Route path="/" element={<HomePage />} />

      <Route
        path="/student-portal"
        element={
          <LoginGate>
            <StudentPortalPage />
          </LoginGate>
        }
      >
        <Route index element={<Navigate to="registration" replace />} />
        <Route path="registration" element={<RegistrationSection />} />
        <Route path="online-exam" element={<OnlineExamSection />} />
        <Route path="result" element={<ResultSection />} />
        <Route path="profile" element={<ProfileSection />} />
        <Route path="dispute" element={<DisputeSection />} />
      </Route>

      <Route
        path="/exam-entry"
        element={
          <LoginGate>
            <ExamEntryPage />
          </LoginGate>
        }
      >
        <Route index element={<Navigate to="create" replace />} />
        <Route path="create" element={<CreateExamSection />} />
        <Route path="bank" element={<ExamBankSection />} />
        <Route path="result" element={<StudentsResultSection />} />
      </Route>

      <Route
        path="/super-admin"
        element={
          <LoginGate>
            <SuperAdminPage />
          </LoginGate>
        }
      >
        <Route index element={<Navigate to="release" replace />} />
        <Route path="release" element={<ReleaseExamsSection />} />
        <Route path="courses" element={<CoursesSection />} />
        <Route path="students" element={<StudentsSection />} />
        <Route path="disputes" element={<DisputesSection />} />
        <Route path="audit" element={<AuditLogSection />} />
        <Route path="analysis" element={<AnalysisSection />} />
      </Route>

      <Route
        path="/sys-admin"
        element={
          <LoginGate>
            <SysAdminPage />
          </LoginGate>
        }
      >
        <Route index element={<Navigate to="users" replace />} />
        <Route path="users" element={<UsersSection />} />
        <Route path="approvals" element={<ApprovalsSection />} />
        <Route path="groups" element={<TeacherGroupsSection />} />
        <Route path="platform-pin" element={<PlatformPinSection />} />
        <Route path="audit" element={<AuditLogSection />} />
      </Route>

      <Route path="/settings" element={<SettingsPage />} />
      <Route path="/about" element={<AboutPage />} />
      <Route path="/sign-up" element={<SignUpPage />} />
      <Route path="*" element={<HomePage />} />
    </Routes>
  );
}
