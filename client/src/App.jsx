import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import AdminLayout from './pages/admin/AdminLayout';
import AdminDashboard from './pages/admin/AdminDashboard';
import ManageTermsPage from './pages/admin/ManageTermsPage';
import ManageCatalogPage from './pages/admin/ManageCatalogPage';
function App() {
  return (
    <BrowserRouter>
      <Routes>
        {/* Redirect root to admin dashboard for now */}
        <Route path="/" element={<Navigate to="/admin" replace />} />
        

        {/* Admin Portal Routes */}
        <Route path="/admin" element={<AdminLayout />}>
          <Route index element={<AdminDashboard />} />
          <Route path="terms" element={<ManageTermsPage />} />
          { //Add future pages here:
              //<Route path="users" element={<ManageUsersPage />} />
              <Route path="catalog" element={<ManageCatalogPage />} />
              //<Route path="offerings" element={<ManageOfferingsPage />} />
          }
        </Route>
      </Routes>
    </BrowserRouter>
  );
}

export default App;