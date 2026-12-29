import { Navigate, Route, Routes } from 'react-router-dom';
import HomePage from '../pages/HomePage';
import StudentPortalPage from '../pages/StudentPortalPage';
import StudentRegisterPage from '../pages/StudentRegisterPage';
import RegistrationSection from '../pages/student-portal/RegistrationSection';
import OnlineExamSection from '../pages/student-portal/OnlineExamSection';
import ResultSection from '../pages/student-portal/ResultSection';
import ProfileSection from '../pages/student-portal/ProfileSection';
import DisputeSection from '../pages/student-portal/DisputeSection';
import ExamBankSection from '../pages/student-portal/ExamBankSection';
import ExamEntryPage from '../pages/ExamEntryPage';
import CreateExamSection from '../pages/exam-entry/CreateExamSection';
import ExamBankSectionTeacher from '../pages/exam-entry/ExamBankSection';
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
import ClassesSection from '../pages/sys-admin/ClassesSection';
import TeacherGroupsSection from '../pages/sys-admin/TeacherGroupsSection';
import PlatformPinSection from '../pages/sys-admin/PlatformPinSection';
import SettingsPage from '../pages/SettingsPage';
import AboutPage from '../pages/AboutPage';
import SignUpPage from '../pages/SignUpPage';
import { LoginGate } from '../components/auth/LoginGate';
import { StudentLoginGate } from '../components/auth/StudentLoginGate';
import { RoleLoginGate } from '../components/auth/RoleLoginGate';
import TeacherRegisterPage from '../pages/TeacherRegisterPage';
import SuperAdminRegisterPage from '../pages/SuperAdminRegisterPage';
import SysAdminRegisterPage from '../pages/SysAdminRegisterPage';

export function AppRoutes() {
  return (
    <Routes>
      <Route path="/" element={<HomePage />} />

      {/* Public register pages */}
      <Route path="/student-register" element={<StudentRegisterPage />} />
      <Route path="/exam-entry/register" element={<TeacherRegisterPage />} />
      <Route path="/super-admin/register" element={<SuperAdminRegisterPage />} />
      <Route path="/sys-admin/register" element={<SysAdminRegisterPage />} />

      <Route
        path="/student-portal"
        element={
          <StudentLoginGate>
            <StudentPortalPage />
          </StudentLoginGate>
        }
      >
        <Route index element={<Navigate to="registration" replace />} />
        <Route path="registration" element={<RegistrationSection />} />
        <Route path="online-exam" element={<OnlineExamSection />} />
        <Route path="exam-bank" element={<ExamBankSection />} />
        <Route path="result" element={<ResultSection />} />
        <Route path="profile" element={<ProfileSection />} />
        <Route path="dispute" element={<DisputeSection />} />
      </Route>

      <Route
        path="/exam-entry"
        element={
          <RoleLoginGate
            role="teacher"
            idLabel="Teacher ID"
            idPlaceholder="e.g. 100004"
            registerPath="/exam-entry/register"
            registerLabel="New teacher? Register here"
          >
            <ExamEntryPage />
          </RoleLoginGate>
        }
      >
        <Route index element={<Navigate to="create" replace />} />
        <Route path="create" element={<CreateExamSection />} />
        <Route path="bank" element={<ExamBankSectionTeacher />} />
        <Route path="result" element={<StudentsResultSection />} />
      </Route>

      <Route
        path="/super-admin"
        element={
          <RoleLoginGate
            role="super-admin"
            idLabel="Admin ID"
            idPlaceholder="e.g. 200002"
            registerPath="/super-admin/register"
            registerLabel="New SuperAdmin? Register here"
          >
            <SuperAdminPage />
          </RoleLoginGate>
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
          <RoleLoginGate
            role="sys-admin"
            idLabel="Admin ID"
            idPlaceholder="e.g. 300001"
            registerPath="/sys-admin/register"
            registerLabel="New SysAdmin? Register here"
          >
            <SysAdminPage />
          </RoleLoginGate>
        }
      >
        <Route index element={<Navigate to="users" replace />} />
        <Route path="users" element={<UsersSection />} />
        <Route path="approvals" element={<ApprovalsSection />} />
        <Route path="classes" element={<ClassesSection />} />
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
