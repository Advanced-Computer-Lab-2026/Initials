import { Navigate, Route } from 'react-router-dom'
import ScheduleLayout from './components/ScheduleLayout'
import MySchedulePage from './pages/MySchedulePage'
import RegisteredCoursesPage from './pages/RegisteredCoursesPage'
import SwapGroupsPage from './pages/SwapGroupsPage'
import GroupsPage from './pages/GroupsPage'
import LectureGroupEditorPage from './pages/LectureGroupEditorPage'
import TutorialEditorPage from './pages/TutorialEditorPage'
import AssignGroupPage from './pages/AssignGroupPage'
import { useAuth } from '../../context/AuthContext'

function NormalStudentOnly({ children }) {
  const { user } = useAuth()
  return user.studentType === 'Advising' ? <Navigate to="/student/schedule" replace /> : children
}

export const studentScheduleRoutes = (
  <Route element={<ScheduleLayout />}>
    <Route path="/student/schedule" element={<MySchedulePage />} />
    <Route path="/student/courses" element={<RegisteredCoursesPage />} />
    <Route path="/student/courses/:offeringId" element={<RegisteredCoursesPage />} />
    <Route path="/student/swap-groups" element={<NormalStudentOnly><SwapGroupsPage /></NormalStudentOnly>} />
  </Route>
);

export const coordinatorScheduleRoutes = (
  <Route element={<ScheduleLayout />}>
    <Route path="/coordinator/groups" element={<GroupsPage />} />
    <Route path="/coordinator/groups/new" element={<LectureGroupEditorPage />} />
    <Route path="/coordinator/groups/:groupId/edit" element={<LectureGroupEditorPage />} />
    <Route path="/coordinator/groups/:groupId/tutorials/new" element={<TutorialEditorPage />} />
    <Route path="/coordinator/tutorials/:templateId/edit" element={<TutorialEditorPage />} />
    <Route path="/coordinator/templates" element={<Navigate to="/coordinator/groups" replace />} />
    <Route path="/coordinator/assign" element={<AssignGroupPage />} />
  </Route>
);
