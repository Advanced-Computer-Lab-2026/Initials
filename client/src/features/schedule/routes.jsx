import { Route } from 'react-router'
import ScheduleLayout from './components/ScheduleLayout'
import MySchedulePage from './pages/MySchedulePage'
import RegisteredCoursesPage from './pages/RegisteredCoursesPage'
import SwapGroupsPage from './pages/SwapGroupsPage'
import TemplatesListPage from './pages/TemplatesListPage'
import TemplateEditorPage from './pages/TemplateEditorPage'
import AssignGroupPage from './pages/AssignGroupPage'

// Schedule Rendering routes (Reqs 28–34). Mounted from App.jsx.
export const scheduleRoutes = (
  <Route element={<ScheduleLayout />}>
    {/* Req 31 */}
    <Route path="/student/schedule" element={<MySchedulePage />} />
    {/* Req 32 + Req 33 (selected course) */}
    <Route path="/student/courses" element={<RegisteredCoursesPage />} />
    <Route path="/student/courses/:offeringId" element={<RegisteredCoursesPage />} />
    {/* Req 34 */}
    <Route path="/student/swap-groups" element={<SwapGroupsPage />} />
    {/* Req 28 + 29 (+ publish / unpublish) */}
    <Route path="/coordinator/templates" element={<TemplatesListPage />} />
    <Route path="/coordinator/templates/new" element={<TemplateEditorPage />} />
    <Route path="/coordinator/templates/:templateId/edit" element={<TemplateEditorPage />} />
    {/* Req 30 */}
    <Route path="/coordinator/assign" element={<AssignGroupPage />} />
  </Route>
);
