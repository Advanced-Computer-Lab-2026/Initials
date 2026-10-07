import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import StudentWorkflowList from './StudentWorkflowList.jsx'

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <StudentWorkflowList />
  </StrictMode>,
)
