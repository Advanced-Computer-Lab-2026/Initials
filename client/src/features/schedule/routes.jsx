import { Navigate, Route } from 'react-router-dom'
import ScheduleLayout from './components/ScheduleLayout'
import MySchedulePage from './pages/MySchedulePage'
import RegisteredCoursesPage from './pages/RegisteredCoursesPage'
import SwapGroupsPage from './pages/SwapGroupsPage'
import RequestSwapPage from './pages/RequestSwapPage'
import OpenSwapRequestsPage from './pages/OpenSwapRequestsPage'
import MySwapRequestsPage from './pages/MySwapRequestsPage'
import GroupsPage from './pages/GroupsPage'
import LectureGroupEditorPage from './pages/LectureGroupEditorPage'
import TutorialEditorPage from './pages/TutorialEditorPage'
import AssignGroupPage from './pages/AssignGroupPage'
import SlotChangeRequests from '../../pages/SlotChangeRequests'
import { useAuth } from '../../context/AuthContext'

// Whole-schedule swaps are for normal students only (req 34); advising students go back to their schedule.
function NormalStudentOnly({ children }) {
  const { user } = useAuth()
  return user.studentType === 'Advising' ? <Navigate to="/student/schedule" replace /> : children
}

function AdvisingStudentOnly({ children }) {
  const { user } = useAuth()
  return user.studentType === 'Advising' ? children : <Navigate to="/student/schedule" replace />
}

// Schedule and slot-change routes (Reqs 28–34, 40–42, 49). App.jsx mounts each group
// inside the portal layout, behind the matching role check.
export const studentScheduleRoutes = (
  <Route element={<ScheduleLayout />}>
    {/* Req 31 + Req 49 */}
    <Route path="/student/schedule" element={<MySchedulePage />} />
    {/* Reqs 40–42: submit, view and withdraw slot-change requests. */}
    <Route path="/student/slot-change-requests" element={<AdvisingStudentOnly><SlotChangeRequests /></AdvisingStudentOnly>} />
    {/* Req 32 + Req 33 (selected course) */}
    <Route path="/student/courses" element={<RegisteredCoursesPage />} />
    <Route path="/student/courses/:offeringId" element={<RegisteredCoursesPage />} />
    {/* Req 34 */}
    <Route path="/student/swap-groups" element={<NormalStudentOnly><SwapGroupsPage /></NormalStudentOnly>} />
    {/* Req 35 */}
    <Route path="/student/swap-request" element={<NormalStudentOnly><RequestSwapPage /></NormalStudentOnly>} />
    {/* Req 36 */}
    <Route path="/student/swap-requests" element={<NormalStudentOnly><OpenSwapRequestsPage /></NormalStudentOnly>} />
    {/* Req 38 + Req 39 (withdraw) */}
    <Route path="/student/my-swap-requests" element={<NormalStudentOnly><MySwapRequestsPage /></NormalStudentOnly>} />
  </Route>
);

export const coordinatorScheduleRoutes = (
  <Route element={<ScheduleLayout />}>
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
