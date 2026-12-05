import { Navigate, Route, Routes } from 'react-router-dom';
import Layout from './components/Layout/Layout.jsx';
import ProtectedRoute from './components/ProtectedRoute/ProtectedRoute.jsx';
import { AuthProvider } from './context/AuthContext.jsx';
import { CartProvider } from './context/CartContext.jsx';
import CartPage from './pages/CartPage/CartPage.jsx';
import CatalogPage from './pages/CatalogPage/CatalogPage.jsx';
import ExamFormPage from './pages/ExamFormPage/ExamFormPage.jsx';
import ExamListPage from './pages/ExamListPage/ExamListPage.jsx';
import LoginPage from './pages/LoginPage/LoginPage.jsx';
import MyOrdersPage from './pages/MyOrdersPage/MyOrdersPage.jsx';
import NotFoundPage from './pages/NotFoundPage/NotFoundPage.jsx';
import ProductDetailPage from './pages/ProductDetailPage/ProductDetailPage.jsx';
import ProductFormPage from './pages/ProductFormPage/ProductFormPage.jsx';

function App() {
  return (
    <AuthProvider>
      <CartProvider>
        <Routes>
          <Route element={<Layout />}>
            <Route index element={<Navigate to="/catalogo" replace />} />

            {/* Store: public screens */}
            <Route path="catalogo" element={<CatalogPage />} />
            <Route path="catalogo/:id" element={<ProductDetailPage />} />
            <Route path="carrito" element={<CartPage />} />
            <Route path="ingresar" element={<LoginPage />} />

            {/* Store: any logged-in user */}
            <Route element={<ProtectedRoute />}>
              <Route path="mis-pedidos" element={<MyOrdersPage />} />
            </Route>

            {/* Store: profe or staff only */}
            <Route element={<ProtectedRoute requireManager />}>
              <Route path="catalogo/nuevo" element={<ProductFormPage />} />
              <Route path="catalogo/:id/editar" element={<ProductFormPage />} />
            </Route>

            {/* Lab 12 quizzes */}
            <Route path="exams" element={<ExamListPage />} />
            <Route path="exams/new" element={<ExamFormPage />} />

            <Route path="*" element={<NotFoundPage />} />
          </Route>
        </Routes>
      </CartProvider>
    </AuthProvider>
  );
}

export default App;
