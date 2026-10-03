import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import StudentDetails from './StudentDetails.jsx'

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <StudentDetails />
  </StrictMode>,
)
