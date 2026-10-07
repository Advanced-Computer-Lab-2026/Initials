import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import StudentSearch from './StudentSearch.jsx'

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <StudentSearch />
  </StrictMode>,
)
