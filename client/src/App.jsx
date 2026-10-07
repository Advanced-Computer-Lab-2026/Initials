import { Navigate, Route, Routes } from 'react-router'
import { scheduleRoutes } from './features/schedule/routes.jsx'

// Each team can add its own route group here, e.g. {authRoutes}.
export default function App() {
  return (
    <Routes>
      {scheduleRoutes}
      <Route path="*" element={<Navigate to="/student/schedule" replace />} />
    </Routes>
  )
}
