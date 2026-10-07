import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import AdminLayout from './pages/admin/AdminLayout';
import AdminDashboard from './pages/admin/AdminDashboard';
import ManageTermsPage from './pages/admin/ManageTermsPage';
import ManageCatalogPage from './pages/admin/ManageCatalogPage';
import ManageOfferingsPage from './pages/admin/ManageOfferingsPage';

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
          <Route path="catalog" element={<ManageCatalogPage />} />
          <Route path="offerings" element={<ManageOfferingsPage />} />
          {/* <Route path="users" element={<ManageUsersPage />} /> */}
        </Route>
      </Routes>
    </BrowserRouter>
  );
}

export default App;
