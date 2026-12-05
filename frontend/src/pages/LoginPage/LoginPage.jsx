import { useState } from 'react';
import { Navigate, useNavigate, useSearchParams } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext.jsx';
import { authService } from '../../services/authService.js';
import { ERROR_KIND, parseApiError } from '../../services/errors.js';
import { safeNextPath } from '../../utils/safeRedirect.js';
import './LoginPage.css';

const EMPTY_FORM = { username: '', password: '' };

/** Message shown above the form for each kind of failed login. */
function loginErrorMessage(error) {
  if (error.kind === ERROR_KIND.AUTH) {
    // 401 from LoginView: wrong credentials or inactive account.
    return error.message;
  }
  if (error.kind === ERROR_KIND.VALIDATION) {
    return 'Completa el usuario y la contraseña.';
  }
  return `${error.title}. ${error.message}`;
}

/**
 * /ingresar: controlled username/password form. On success it stores the
 * session through AuthContext and returns to the page given in ?next=
 * (only paths inside the app) or to the catalog.
 */
function LoginPage() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const nextPath = safeNextPath(searchParams.get('next'));
  const { isAuthenticated, login } = useAuth();

  const [form, setForm] = useState(EMPTY_FORM);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState(null);
  const fieldErrors = error?.fieldErrors ?? {};

  const handleChange = (event) => {
    const { name, value } = event.target;
    setForm((current) => ({ ...current, [name]: value }));
  };

  const handleSubmit = async (event) => {
    event.preventDefault();
    if (isSubmitting) {
      return;
    }
    setIsSubmitting(true);
    setError(null);
    try {
      const session = await authService.login(form);
      login(session);
      navigate(nextPath, { replace: true });
    } catch (err) {
      const parsed = parseApiError(err);
      if (parsed) {
        setError(parsed);
        setIsSubmitting(false);
      }
    }
  };

  // Already logged in (e.g. opened /ingresar from history): nothing to do here.
  // While submitting, handleSubmit itself navigates after a successful login.
  if (isAuthenticated && !isSubmitting) {
    return <Navigate to={nextPath} replace />;
  }

  return (
    <section className="login-page">
      <form className="login-form card" onSubmit={handleSubmit} noValidate aria-labelledby="login-title">
        <header>
          <h1 id="login-title">Ingresar</h1>
          <p>Usa tu cuenta de la tienda para comprar y ver tus pedidos.</p>
        </header>

        {error && (
          <div className="login-form__alert" role="alert">
            {loginErrorMessage(error)}
          </div>
        )}

        <div className="login-form__field">
          <label htmlFor="login-username">Usuario</label>
          <input
            id="login-username"
            name="username"
            type="text"
            autoComplete="username"
            autoCapitalize="none"
            spellCheck={false}
            value={form.username}
            onChange={handleChange}
            aria-invalid={Boolean(fieldErrors.username) || undefined}
            aria-describedby={fieldErrors.username ? 'login-username-error' : undefined}
          />
          {fieldErrors.username && (
            <small id="login-username-error" className="login-form__error">
              {fieldErrors.username}
            </small>
          )}
        </div>

        <div className="login-form__field">
          <label htmlFor="login-password">Contraseña</label>
          <input
            id="login-password"
            name="password"
            type="password"
            autoComplete="current-password"
            value={form.password}
            onChange={handleChange}
            aria-invalid={Boolean(fieldErrors.password) || undefined}
            aria-describedby={fieldErrors.password ? 'login-password-error' : undefined}
          />
          {fieldErrors.password && (
            <small id="login-password-error" className="login-form__error">
              {fieldErrors.password}
            </small>
          )}
        </div>

        <button type="submit" className="btn btn-primary login-form__submit" disabled={isSubmitting}>
          {isSubmitting ? 'Ingresando…' : 'Ingresar'}
        </button>
      </form>
    </section>
  );
}

export default LoginPage;
