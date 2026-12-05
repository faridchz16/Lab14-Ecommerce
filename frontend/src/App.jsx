import { Navigate, Route, Routes } from 'react-router-dom';
import Layout from './components/Layout/Layout.jsx';
import { AuthProvider } from './context/AuthContext.jsx';
import CatalogPage from './pages/CatalogPage/CatalogPage.jsx';
import ExamFormPage from './pages/ExamFormPage/ExamFormPage.jsx';
import ExamListPage from './pages/ExamListPage/ExamListPage.jsx';
import LoginPage from './pages/LoginPage/LoginPage.jsx';
import NotFoundPage from './pages/NotFoundPage/NotFoundPage.jsx';
import ProductFormPage from './pages/ProductFormPage/ProductFormPage.jsx';

function App() {
  return (
    <AuthProvider>
      <Routes>
        <Route element={<Layout />}>
          <Route index element={<Navigate to="/exams" replace />} />
          <Route path="catalogo" element={<CatalogPage />} />
          <Route path="catalogo/nuevo" element={<ProductFormPage />} />
          <Route path="catalogo/:id/editar" element={<ProductFormPage />} />
          <Route path="ingresar" element={<LoginPage />} />
          <Route path="exams" element={<ExamListPage />} />
          <Route path="exams/new" element={<ExamFormPage />} />
          <Route path="*" element={<NotFoundPage />} />
        </Route>
      </Routes>
    </AuthProvider>
  );
}

export default App;
