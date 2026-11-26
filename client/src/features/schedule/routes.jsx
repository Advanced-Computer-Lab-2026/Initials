import { lazy } from 'react'
import { Navigate, Route } from 'react-router-dom'
import ScheduleLayout from './components/ScheduleLayout'

import SwapLayout from './components/SwapLayout'

import { useAuth } from '../../context/AuthContext'

const MySchedulePage = lazy(() => import('./pages/MySchedulePage'))
const RegisteredCoursesPage = lazy(() => import('./pages/RegisteredCoursesPage'))
const RequestSwapPage = lazy(() => import('./pages/RequestSwapPage'))
const OpenSwapRequestsPage = lazy(() => import('./pages/OpenSwapRequestsPage'))
const MySwapRequestsPage = lazy(() => import('./pages/MySwapRequestsPage'))
const GroupsPage = lazy(() => import('./pages/GroupsPage'))
const LectureGroupEditorPage = lazy(() => import('./pages/LectureGroupEditorPage'))
const TutorialEditorPage = lazy(() => import('./pages/TutorialEditorPage'))
const SlotChangeRequests = lazy(() => import('../../pages/SlotChangeRequests'))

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
    <Route path="/student/schedule" element={<MySchedulePage />} />
    {/* Reqs 40–42: submit, view and withdraw slot-change requests. */}
    <Route path="/student/slot-change-requests" element={<AdvisingStudentOnly><SlotChangeRequests /></AdvisingStudentOnly>} />
    {/* Req 32 + Req 33 (selected course) */}
    <Route path="/student/courses" element={<RegisteredCoursesPage />} />
    <Route path="/student/courses/:offeringId" element={<RegisteredCoursesPage />} />
    <Route path="/student/swap-groups" element={<Navigate to="/student/swap-request" replace />} />
    <Route element={<NormalStudentOnly><SwapLayout /></NormalStudentOnly>}>
      <Route path="/student/swap-request" element={<RequestSwapPage />} />
      <Route path="/student/swap-requests" element={<OpenSwapRequestsPage />} />
      <Route path="/student/my-swap-requests" element={<MySwapRequestsPage />} />
    </Route>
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
    <Route path="/coordinator/assign" element={<Navigate to="/students" replace />} />
  </Route>
);
