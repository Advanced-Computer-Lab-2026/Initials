import { Navigate, Route } from 'react-router'
import ScheduleLayout from './components/ScheduleLayout'
import MySchedulePage from './pages/MySchedulePage'
import RegisteredCoursesPage from './pages/RegisteredCoursesPage'
import SwapGroupsPage from './pages/SwapGroupsPage'
import GroupsPage from './pages/GroupsPage'
import LectureGroupEditorPage from './pages/LectureGroupEditorPage'
import TutorialEditorPage from './pages/TutorialEditorPage'
import AssignGroupPage from './pages/AssignGroupPage'

// Schedule Rendering routes (Reqs 28–34, 49). Mounted from App.jsx.
export const scheduleRoutes = (
  <Route element={<ScheduleLayout />}>
    {/* Req 31 + Req 49 */}
    <Route path="/student/schedule" element={<MySchedulePage />} />
    {/* Req 32 + Req 33 (selected course) */}
    <Route path="/student/courses" element={<RegisteredCoursesPage />} />
    <Route path="/student/courses/:offeringId" element={<RegisteredCoursesPage />} />
    {/* Req 34 */}
    <Route path="/student/swap-groups" element={<SwapGroupsPage />} />
    {/* Req 28 + 29: groups (shared lectures, days off) and their tutorials */}
    <Route path="/coordinator/groups" element={<GroupsPage />} />
    <Route path="/coordinator/groups/new" element={<LectureGroupEditorPage />} />
    <Route path="/coordinator/groups/:groupId/edit" element={<LectureGroupEditorPage />} />
    <Route path="/coordinator/groups/:groupId/tutorials/new" element={<TutorialEditorPage />} />
    <Route path="/coordinator/tutorials/:templateId/edit" element={<TutorialEditorPage />} />
    <Route path="/coordinator/templates" element={<Navigate to="/coordinator/groups" replace />} />
    {/* Req 30 */}
    <Route path="/coordinator/assign" element={<AssignGroupPage />} />
  </Route>
);
