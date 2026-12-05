import { useEffect, useState } from 'react';
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import CategoryFilter from '../../components/CategoryFilter/CategoryFilter.jsx';
import ErrorMessage from '../../components/ErrorMessage/ErrorMessage.jsx';
import Pagination from '../../components/Pagination/Pagination.jsx';
import ProductGrid from '../../components/ProductGrid/ProductGrid.jsx';
import ProductGridSkeleton from '../../components/ProductGridSkeleton/ProductGridSkeleton.jsx';
import { useAuth } from '../../context/AuthContext.jsx';
import { useCart } from '../../context/CartContext.jsx';
import { useCategories } from '../../hooks/useCategories.js';
import { useProducts } from '../../hooks/useProducts.js';
import { parseApiError } from '../../services/errors.js';
import { productService } from '../../services/productService.js';
import './CatalogPage.css';

// Must match CatalogPagination.page_size in backend/catalog/pagination.py.
const PAGE_SIZE = 12;

function CatalogPage() {
  // Page and category live in the URL (?categoria=<slug>&page=2), so a reload
  // or a shared link opens the same view. The slug is readable; the API
  // filters by id, so the slug is resolved with the loaded categories.
  const [searchParams, setSearchParams] = useSearchParams();
  // Only profe or staff see Nuevo producto, Editar and Eliminar (the API
  // enforces the same rule; hiding them avoids buttons that end in 403).
  const { canManageCatalog } = useAuth();
  const cart = useCart();
  const page = Math.max(1, Number(searchParams.get('page')) || 1);
  const slug = searchParams.get('categoria') ?? '';

  // A notice can arrive from the product form through the router state.
  const location = useLocation();
  const navigate = useNavigate();
  const [notice, setNotice] = useState(location.state?.notice ?? null);

  // Consume the router state once: otherwise the browser keeps it in the
  // history entry and the notice reappears after a manual reload.
  useEffect(() => {
    if (location.state?.notice) {
      navigate(`${location.pathname}${location.search}`, { replace: true, state: null });
    }
  }, [location, navigate]);

  const categoriesState = useCategories();
  const { categories } = categoriesState;
  const selectedCategory = slug && categories ? (categories.find((item) => item.slug === slug) ?? null) : null;
  const isUnknownSlug = Boolean(slug && categories && !selectedCategory);
  // With a slug in the URL, products wait until it is resolved to an id.
  const isWaitingForCategory = Boolean(slug) && !selectedCategory;

  const { data, isLoading, error, reload } = useProducts({
    page,
    category: selectedCategory?.id ?? '',
    enabled: !isWaitingForCategory,
  });

  // Deleted products disappear from the current page without a new request.
  // The list is tied to the response it applies to, so a new page or reload
  // starts clean without an effect.
  const [removed, setRemoved] = useState({ data: null, ids: [] });
  const removedIds = removed.data === data ? removed.ids : [];
  const products = data ? data.results.filter((item) => !removedIds.includes(item.id)) : [];
  const productCount = data ? data.count - removedIds.length : 0;
  const [deletingId, setDeletingId] = useState(null);
  const [deleteErrors, setDeleteErrors] = useState({});

  const handleDelete = async (product) => {
    setDeletingId(product.id);
    setDeleteErrors((current) => {
      const next = { ...current };
      delete next[product.id];
      return next;
    });
    setNotice(null);
    try {
      await productService.remove(product.id);
      setRemoved((current) => ({
        data,
        ids: current.data === data ? [...current.ids, product.id] : [product.id],
      }));
      setNotice({ type: 'success', text: `Se eliminó el producto “${product.name}”.` });
      // The product counts of the filter changed.
      categoriesState.reload();
      // The page became empty: go back one page or bring the next products.
      if (products.length === 1) {
        if (page > 1) {
          goToPage(page - 1);
        } else if (data.next) {
          reload();
        }
      }
    } catch (err) {
      const parsed = parseApiError(err);
      if (parsed) {
        setDeleteErrors((current) => ({ ...current, [product.id]: parsed }));
      }
    } finally {
      setDeletingId(null);
    }
  };

  const updateUrl = ({ categoria = slug, page: nextPage = 1 }) => {
    const params = {};
    if (categoria) params.categoria = categoria;
    if (nextPage > 1) params.page = String(nextPage);
    setSearchParams(params);
  };

  // A new category always starts on page 1.
  const selectCategory = (nextSlug) => updateUrl({ categoria: nextSlug });

  const goToPage = (nextPage) => {
    updateUrl({ page: nextPage });
    window.scrollTo?.({ top: 0, behavior: 'smooth' });
  };

  // Without a category in the URL a failed category request must not block
  // the products: the filter shows its own small error with "Reintentar".
  // When the products failed too (e.g. Django is down) a single error is
  // shown: its "Reintentar" asks again for products and categories.
  const showFilter = !(categoriesState.error && (slug || error));
  const retryAll = () => {
    reload();
    if (categoriesState.error) {
      categoriesState.reload();
    }
  };

  return (
    <section className="catalog-page">
      <header className="catalog-page__header">
        <div>
          <h1>Catálogo</h1>
          <p>
            {selectedCategory
              ? selectedCategory.description || `Productos de ${selectedCategory.name}.`
              : 'Productos de la tienda obtenidos desde la API de Django (GET /api/products/).'}
          </p>
        </div>
        <div className="catalog-page__actions">
          <button type="button" className="btn btn-secondary" onClick={reload} disabled={isLoading}>
            ↻ Actualizar
          </button>
          {canManageCatalog && (
            <Link className="btn btn-primary" to="/catalogo/nuevo">
              + Nuevo producto
            </Link>
          )}
        </div>
      </header>

      {notice && (
        <div className="catalog-page__flash" role="status">
          <span>{notice.text}</span>
          <button type="button" onClick={() => setNotice(null)} aria-label="Cerrar aviso">
            ×
          </button>
        </div>
      )}

      {showFilter && (
        <CategoryFilter
          categories={categories}
          selectedSlug={selectedCategory ? slug : ''}
          onSelect={selectCategory}
          error={categoriesState.error}
          onRetry={categoriesState.reload}
        />
      )}

      {renderContent()}
    </section>
  );

  function renderContent() {
    // The shared link points to a category that does not exist (anymore).
    if (isUnknownSlug) {
      return (
        <div className="catalog-page__empty card" role="alert">
          <h2>No existe la categoría “{slug}”</h2>
          <p>Puede que se haya renombrado o eliminado.</p>
          <button type="button" className="btn btn-primary" onClick={() => selectCategory('')}>
            Ver todos los productos
          </button>
        </div>
      );
    }
    // The slug cannot be resolved because the categories did not load.
    if (slug && categoriesState.error) {
      return <ErrorMessage error={categoriesState.error} onRetry={categoriesState.reload} />;
    }
    // 1) Error: takes priority, the user must know the request failed.
    if (error) {
      return <ErrorMessage error={error} onRetry={retryAll} />;
    }
    // 2) Loading: nothing to show yet.
    if (isLoading && !data) {
      return <ProductGridSkeleton cards={8} />;
    }
    // 3) Data: empty or with products.
    if (products.length === 0) {
      return selectedCategory ? (
        <div className="catalog-page__empty card">
          <h2>No hay productos en {selectedCategory.name}</h2>
          <p>Prueba con otra categoría.</p>
          <button type="button" className="btn btn-primary" onClick={() => selectCategory('')}>
            Ver todos los productos
          </button>
        </div>
      ) : (
        <div className="catalog-page__empty card">
          <h2>Todavía no hay productos en el catálogo</h2>
          <p>Cuando se registren productos aparecerán aquí.</p>
        </div>
      );
    }
    return (
      <>
        <ProductGrid
          products={products}
          isRefreshing={isLoading}
          onDelete={canManageCatalog ? handleDelete : undefined}
          onAddToCart={cart.add}
          cartQuantityOf={cart.quantityOf}
          deletingId={deletingId}
          deleteErrors={deleteErrors}
        />
        <Pagination
          page={page}
          count={productCount}
          pageSize={PAGE_SIZE}
          hasPrevious={Boolean(data.previous)}
          hasNext={Boolean(data.next)}
          onChange={goToPage}
          disabled={isLoading}
          itemLabel="producto(s)"
        />
      </>
    );
  }
}

export default CatalogPage;
