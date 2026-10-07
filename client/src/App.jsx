import { BrowserRouter, Routes, Route, Navigate } from "react-router-dom";
import { AuthProvider } from "./auth/AuthContext";
import { ToastProvider } from "./components/Toast";
import Layout from "./components/Layout";
import TemplatesListPage from "./pages/coordinator/TemplatesListPage";
import TemplateFormPage from "./pages/coordinator/TemplateFormPage";
import AssignStudentPage from "./pages/coordinator/AssignStudentPage";

export default function App() {
  return (
    <AuthProvider>
      <ToastProvider>
        <BrowserRouter>
          <Routes>
            <Route path="/" element={<Layout />}>
              <Route
                index
                element={<Navigate to="/coordinator/templates" />}
              />
              <Route
                path="coordinator/templates"
                element={<TemplatesListPage />}
              />
              <Route
                path="coordinator/templates/new"
                element={<TemplateFormPage />}
              />
              <Route
                path="coordinator/templates/:id/edit"
                element={<TemplateFormPage />}
              />
              <Route
                path="coordinator/assign"
                element={<AssignStudentPage />}
              />
            </Route>
          </Routes>
        </BrowserRouter>
      </ToastProvider>
    </AuthProvider>
  );
}