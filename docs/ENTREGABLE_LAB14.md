# Entregable — Laboratorio 14: pedidos, ingreso, carrito y mis pedidos

**Curso:** Desarrollo de Aplicaciones Empresariales (4-C24-A) · **Semana:** 14 · **Docente:** Michael Montgomery Rosell
**Alumno:** Farid Chávez Campos
**Repositorio:** <https://github.com/faridchz16/Lab14-Ecommerce> (parte del proyecto del Lab 13, con todo su historial)

El laboratorio completa la tienda del Lab 13: pedidos con sus líneas (`orders`), ingreso por token (`accounts`), sesión y rutas protegidas en React, carrito compartido y persistente, confirmación del pedido con control de existencias en el servidor y la pantalla «Mis pedidos». El catálogo del Lab 13 y los cuestionarios del Lab 12 siguen funcionando: sus pruebas pasan.

Reglas seguidas: un commit por paso con mensaje en español; código y nombres en inglés y documentación en español; **ninguna contraseña real** en el código, el README, los commits ni las capturas. Las pruebas usan usuarios inventados que solo existen en la base de datos de prueba (contraseñas aleatorias generadas en cada ejecución o `force_login`/`force_authenticate`), y las capturas se tomaron sobre una copia temporal de la base de datos con un usuario `demo` borrado al terminar.

| Paso | Tema | Commit |
|---|---|---|
| 1 | App `orders` con `Order` y `OrderItem` | `e691554` |
| 2 | Migración y panel de administración | `396e9d2` |
| 3 | App `accounts`: login, logout y me | `6e8565f` |
| 4 | Rutas `/api/auth/` y política del catálogo | `f4e00d7` |
| 5 | `authService` y pantalla `/ingresar` | `c007133` |
| 6 | `AuthContext`, token en `apiClient` y botones por rol | `2897dba` |
| 7 | Rutas de la tienda, detalle y `ProtectedRoute` | `a25eae2` |
| 8 | `CartContext` con `useReducer` y `localStorage` | `377dbe5` |
| 9 | Página del carrito | `0ac72ea` |
| 10 | API de pedidos (servidor) y confirmación + mis pedidos (cliente) | `b21768f` · `6973684` |
| 11 | Caso de la última unidad | evidencias en `f93dea0` |
| 12 | Evidencias y corrección visual del carrito | `7e754c2` · `f93dea0` |
| 13 | Documentación y entrega | este commit |

Las capturas están en [`docs/evidencias/lab14/`](evidencias/lab14).

---

## Paso 1 — App `orders` con los modelos `Order` y `OrderItem`

**Qué se hizo.** `python manage.py startapp orders`, registro en `INSTALLED_APPS` y los dos modelos con `__str__`, `Meta.ordering`, `verbose_name` en español y restricciones en la base de datos.

**Código relevante** — [`backend/orders/models.py`](../backend/orders/models.py):

```python
class Order(models.Model):
    class Status(models.TextChoices):
        PENDING = 'pending', 'Pendiente'
        PAID = 'paid', 'Pagado'
        SHIPPED = 'shipped', 'Enviado'
        CANCELLED = 'cancelled', 'Cancelado'

    user = models.ForeignKey(settings.AUTH_USER_MODEL, related_name='orders',
                             on_delete=models.CASCADE, verbose_name='usuario')
    created_at = models.DateTimeField('fecha de creación', auto_now_add=True)
    status = models.CharField('estado', max_length=20, choices=Status.choices, default=Status.PENDING)
    total = models.DecimalField('total', max_digits=10, decimal_places=2, default=Decimal('0.00'),
                                validators=[MinValueValidator(Decimal('0'))])

    class Meta:
        ordering = ['-created_at', '-id']          # most recent orders first
        verbose_name = 'pedido'
        verbose_name_plural = 'pedidos'


class OrderItem(models.Model):
    order = models.ForeignKey(Order, related_name='items', on_delete=models.CASCADE)
    product = models.ForeignKey('catalog.Product', related_name='order_items', on_delete=models.PROTECT)
    quantity = models.PositiveIntegerField('cantidad', default=1, validators=[MinValueValidator(1)])
    unit_price = models.DecimalField('precio unitario', max_digits=10, decimal_places=2)  # price at purchase time

    @property
    def subtotal(self):
        return self.unit_price * self.quantity
```

**Captura.** [`01_admin_pedido_con_lineas.png`](evidencias/lab14/01_admin_pedido_con_lineas.png) (los nombres en español y la relación pedido → líneas).

**Explicación.**
- `unit_price` **copia** el precio del producto al comprar: si el catálogo cambia de precio, los pedidos antiguos no cambian.
- `subtotal` es una propiedad y no una columna, así no puede quedar desincronizado.
- `PROTECT` impide borrar un producto que ya está en un pedido; `CASCADE` borra las líneas con su pedido.
- `CheckConstraint` en la base de datos: total ≥ 0, cantidad ≥ 1 y precio ≥ 0 (además de los validadores de formulario).
- En este commit la app no tiene carpeta `migrations/`; Django crea las tablas directamente al probar y la migración llega en el paso 2.

**Casos de prueba** ([`orders/tests.py`](../backend/orders/tests.py), 20 de modelos): estado `pending` y total `0.00` por defecto, opciones de estado, estado inválido rechazado, `__str__`, `related_name` `orders` e `items`, orden más reciente primero, total negativo y cantidad 0 rechazados por la base de datos, `subtotal`, precio de compra conservado, `CASCADE` al borrar pedido o usuario, `PROTECT` del producto.

## Paso 2 — Migración y panel de administración

**Qué se hizo.** `makemigrations orders` (`0001_initial`) y `orders/admin.py` con el pedido y sus líneas como bloque dentro del formulario.

**Código relevante** — [`backend/orders/admin.py`](../backend/orders/admin.py):

```python
class OrderItemInline(admin.TabularInline):
    model = OrderItem
    fields = ('product', 'quantity', 'unit_price', 'subtotal')
    readonly_fields = ('subtotal',)
    autocomplete_fields = ('product',)
    extra = 0


@admin.register(Order)
class OrderAdmin(admin.ModelAdmin):
    list_display = ('id', 'user', 'created_at', 'status', 'item_count', 'total')
    list_filter = ('status', 'created_at')
    search_fields = ('user__username', 'user__email', 'user__first_name', 'user__last_name')
    list_select_related = ('user',)
    date_hierarchy = 'created_at'
    inlines = [OrderItemInline]
```

**Captura.** [`01_admin_pedido_con_lineas.png`](evidencias/lab14/01_admin_pedido_con_lineas.png) y, del caso real, [`paso11_04b_admin_un_pedido.png`](evidencias/lab14/manual/paso11_04b_admin_un_pedido.png) (listado con filtro por fecha y número de líneas).

**Explicación.** El personal ve y corrige un pedido completo en una sola pantalla: cabecera (usuario, estado, total) y sus líneas. `item_count` se calcula con `annotate(Count('items'))` para no hacer una consulta por fila, y el producto se elige con un buscador (`autocomplete_fields`).

**Casos de prueba** (8 de admin): registro de los modelos, configuración (`list_filter`, `search_fields`, inline), el listado carga, filtro por estado, búsqueda por usuario, el formulario muestra el subtotal, alta de un pedido con una línea y rechazo de cantidad 0. Se entra con `force_login` de un superusuario inventado, sin contraseña.

## Paso 3 — App `accounts`: login, logout y me

**Qué se hizo.** `UserSerializer`, `LoginSerializer`, `LoginView`, `LogoutView` y `MeView`.

**Código relevante** — [`backend/accounts/views.py`](../backend/accounts/views.py):

```python
class LoginView(APIView):
    permission_classes = [AllowAny]
    authentication_classes = []        # a stale token must not block a new login

    def post(self, request):
        serializer = LoginSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)                       # 400 if a field is missing or blank
        user = authenticate(request, username=serializer.validated_data['username'],
                            password=serializer.validated_data['password'])
        if user is None or not user.is_active:
            return Response({'detail': INVALID_CREDENTIALS}, status=status.HTTP_401_UNAUTHORIZED)
        token, _ = Token.objects.get_or_create(user=user)
        return Response({'token': token.key, 'user': UserSerializer(user).data})


class LogoutView(APIView):
    permission_classes = [IsAuthenticated]

    def post(self, request):
        Token.objects.filter(user=request.user).delete()
        return Response(status=status.HTTP_204_NO_CONTENT)
```

```python
class UserSerializer(serializers.ModelSerializer):
    is_profe = serializers.SerializerMethodField()

    class Meta:
        model = User
        fields = ['id', 'username', 'first_name', 'last_name', 'email', 'is_staff', 'is_profe']
```

**Captura.** Postman: [login correcto](evidencias/lab14/manual/postman_01b_login_ok_respuesta.png) (token tapado), [incorrecto](evidencias/lab14/manual/postman_02_login_incorrecto.png), [campos vacíos](evidencias/lab14/manual/postman_03_campos_vacios.png) y [`/me`](evidencias/lab14/manual/postman_04_me_con_token.png).

**Explicación.**
- El mensaje del `401` es **el mismo** para contraseña incorrecta, usuario inexistente o cuenta inactiva («Usuario o contraseña incorrectos, o la cuenta está desactivada.»): así la API no revela qué usuarios existen.
- `trim_whitespace=False` en la contraseña: los espacios son caracteres válidos.
- `UserSerializer` nunca incluye la contraseña; `is_profe` le dice al cliente si mostrar las acciones del catálogo.

**Casos de prueba** ([`accounts/tests.py`](../backend/accounts/tests.py)): éxito con token y usuario, token reutilizado en el segundo login, contraseña incorrecta, usuario inexistente, usuario inactivo, campos ausentes y vacíos (`400`), token caducado en la cabecera que no bloquea el login, `me` con y sin sesión, `logout` borra el token. La contraseña de prueba es `secrets.token_urlsafe(16)`, distinta en cada ejecución.

## Paso 4 — Rutas `/api/auth/` y política del catálogo

**Qué se hizo.** `accounts/urls.py` publicado en `/api/auth/` y un permiso propio para el catálogo.

**Código relevante** — [`backend/catalog/permissions.py`](../backend/catalog/permissions.py):

```python
def is_store_manager(user):
    """Profe group, staff or superuser: the only users who manage the catalog."""
    return bool(user and user.is_authenticated
                and (user.is_superuser or user.is_staff or user.groups.filter(name='profe').exists()))


class CatalogPermission(permissions.BasePermission):
    def has_permission(self, request, view):
        if request.method in permissions.SAFE_METHODS:
            return True
        return is_store_manager(request.user)
```

**Captura.** [`postman_04_me_con_token.png`](evidencias/lab14/manual/postman_04_me_con_token.png) (`/api/auth/me/` respondiendo con el token).

**Explicación.** En el Lab 13 el catálogo usaba `QuizPermission`, que dejaba al grupo `agente` crear y editar productos. Ahora solo profe o staff escriben; compradores y agente leen. El agente del Lab 12 no usa el catálogo y su política sobre los cuestionarios no cambia.

**Casos de prueba.** Flujo completo `login → me → logout` por las URL publicadas (el token borrado deja de funcionar), `me` solo admite `GET`, las rutas anteriores siguen en `200`; en el catálogo, comprador y agente reciben `403` al crear, editar o borrar productos y categorías, y un usuario staff sin grupo sí puede escribir.

## Paso 5 — `authService` y la pantalla `/ingresar`

**Qué se hizo.** `services/authService.js` (`login`, `logout`, `me`), `pages/LoginPage` y `utils/safeRedirect.js`.

**Código relevante** — [`frontend/src/services/authService.js`](../frontend/src/services/authService.js) y [`utils/safeRedirect.js`](../frontend/src/utils/safeRedirect.js):

```js
export const authService = {
  async login({ username, password }) {
    const response = await apiClient.post('/auth/login/', { username, password });
    return response.data;                         // { token, user }
  },
  async logout() { await apiClient.post('/auth/logout/'); },
  async me({ signal } = {}) { return (await apiClient.get('/auth/me/', { signal })).data; },
};

// Only paths inside this app: never "//host" or "https://..." (open redirect).
export function safeNextPath(next, fallback = '/catalogo') {
  if (typeof next !== 'string' || !next.startsWith('/') || next.startsWith('//') || next.includes('\\')) {
    return fallback;
  }
  return next;
}
```

**Captura.** [`03_login.png`](evidencias/lab14/03_login.png) y [`04_login_error.png`](evidencias/lab14/04_login_error.png).

**Explicación.** Formulario controlado (`useState`), botón deshabilitado y con el texto «Ingresando…» mientras envía, y un mensaje distinto para cada error: `401` (mensaje de la API), `400` («Completa el usuario y la contraseña.» y el error bajo cada campo) y servidor apagado («No se pudo conectar con la API…»). Al entrar vuelve a `?next=` solo si es una ruta interna.

**Casos de prueba.** Formulario controlado, envío y navegación al catálogo, vuelta a `?next=`, `?next=` externo ignorado, botón deshabilitado sin doble envío, `401`, `400` por campo, servidor apagado; `safeNextPath` con rutas válidas, externas y `/ingresar`.

## Paso 6 — `AuthContext`, token en `apiClient` y botones por rol

**Qué se hizo.** `services/session.js` (sesión en memoria + `localStorage`), `context/AuthContext.jsx` (`AuthProvider`, `useAuth`), interceptores de `apiClient`, cabecera con «Hola, …» / «Salir» / «Ingresar» y botones del catálogo solo para profe o staff. Se eliminó `VITE_API_TOKEN`.

**Código relevante** — [`frontend/src/services/apiClient.js`](../frontend/src/services/apiClient.js):

```js
apiClient.interceptors.request.use((config) => {
  const token = getToken();                        // from the logged-in session
  if (token) config.headers.Authorization = `Token ${token}`;
  return config;
});

// 401 to a request sent with the current token: the session is closed.
apiClient.interceptors.response.use(undefined, (error) => {
  const token = getToken();
  if (error?.response?.status === 401 && token && error?.config?.headers?.Authorization === `Token ${token}`) {
    clearSession();
  }
  return Promise.reject(error);
});
```

```jsx
export function AuthProvider({ children }) {
  const session = useSyncExternalStore(subscribe, getSession, getSession);
  useEffect(() => { /* one GET /api/auth/me/ at startup, only if a token is stored */ }, []);
  // value: { user, token, isAuthenticated, canManageCatalog, login, logout }
}
```

**Captura.** [`05_cabecera_con_usuario.png`](evidencias/lab14/05_cabecera_con_usuario.png): «Hola, Demo», «Salir» y el catálogo **sin** «Nuevo producto», «Editar» ni «Eliminar» (demo es comprador).

**Explicación.** La sesión vive fuera de React para que `apiClient` pueda leer el token; `AuthContext` se suscribe con `useSyncExternalStore`. Se pide `/me` **una sola vez** al arrancar y solo si hay token guardado. Un `403` no cierra la sesión (el usuario está dentro pero sin permiso); un `401` sí. Ocultar botones es comodidad: la regla real está en el servidor.

**Casos de prueba.** Sesión en estado y `localStorage`, recuperación al recargar (módulo reimportado), `localStorage` bloqueado o JSON corrupto, sincronización entre pestañas, una sola llamada a `/me`, logout con API caída, token en la cabecera, `401` cierra la sesión, `403` no, petición antigua que no borra una sesión nueva, cabecera con nombre o usuario, botones ocultos a visitante y comprador y visibles a staff.

## Paso 7 — Rutas de la tienda, detalle y `ProtectedRoute`

**Qué se hizo.** Rutas `/catalogo`, `/catalogo/:id` (detalle nuevo), `/carrito`, `/ingresar` y `/mis-pedidos`; `components/ProtectedRoute`; alta y edición de productos solo para profe o staff; cabecera con Catálogo, Carrito, Mis pedidos y Exámenes.

**Código relevante** — [`frontend/src/components/ProtectedRoute/ProtectedRoute.jsx`](../frontend/src/components/ProtectedRoute/ProtectedRoute.jsx) y [`App.jsx`](../frontend/src/App.jsx):

```jsx
function ProtectedRoute({ requireManager = false, children }) {
  const { isAuthenticated, canManageCatalog } = useAuth();
  const location = useLocation();
  if (!isAuthenticated) {
    const next = `${location.pathname}${location.search}`;
    return <Navigate to={`/ingresar?next=${encodeURIComponent(next)}`} replace />;
  }
  if (requireManager && !canManageCatalog) {
    return <section role="alert">… No tienes permiso para esta pantalla …</section>;
  }
  return children ?? <Outlet />;
}
```

```jsx
<Route element={<ProtectedRoute />}>
  <Route path="mis-pedidos" element={<MyOrdersPage />} />
</Route>
<Route element={<ProtectedRoute requireManager />}>
  <Route path="catalogo/nuevo" element={<ProductFormPage />} />
  <Route path="catalogo/:id/editar" element={<ProductFormPage />} />
</Route>
```

**Captura.** [`06_detalle_producto.png`](evidencias/lab14/06_detalle_producto.png) y [`10_ruta_protegida_redirige.png`](evidencias/lab14/10_ruta_protegida_redirige.png).

**Explicación.** Sin sesión se redirige al ingreso conservando la página (también su `?query`); un comprador con sesión que abre una pantalla de profe ve un aviso y no se le manda al login (ya ingresó). El detalle muestra imagen, categoría, precio, existencias, descripción y «Agregar al carrito». Los exámenes del Lab 12 siguen en `/exams`.

**Casos de prueba.** Redirección con `?next=` (como pantalla y como grupo de rutas), comprador con sesión entra a `/mis-pedidos`, comprador bloqueado en alta y edición sin pedir el producto, profe y staff entran, ingreso desde `/mis-pedidos` y vuelta, «Salir» cierra la pantalla protegida, rutas públicas, cabecera y exámenes; detalle con carga, datos, agotado, «Editar» solo para profe y producto inexistente con Reintentar.

## Paso 8 — `CartContext` con `useReducer` y `localStorage`

**Qué se hizo.** `context/cartReducer.js` (lógica pura), `context/CartContext.jsx` (`CartProvider`, `useCart`), «Agregar al carrito» en la tarjeta y el detalle, y contador de unidades en la cabecera.

**Código relevante** — [`frontend/src/context/cartReducer.js`](../frontend/src/context/cartReducer.js) y [`CartContext.jsx`](../frontend/src/context/CartContext.jsx):

```js
case CART_ACTIONS.ADD: {
  const line = snapshot(product);                                    // id, name, price, image, stock
  const existing = state.items.find((item) => item.productId === line.productId);
  const quantity = clamp((existing?.quantity ?? 0) + amount, line.stock);   // never above the stock
  if (quantity < 1) return state;                                    // sold out
  ...
}
```

```jsx
export function CartProvider({ children }) {
  const [state, dispatch] = useReducer(cartReducer, undefined, loadCart);   // restored from localStorage
  useEffect(() => { storeCart(state); }, [state]);                           // saved on every change
  ...
}

export function loadCart() {
  try {
    const raw = window.localStorage.getItem(CART_STORAGE_KEY);
    return raw ? sanitizeCart(JSON.parse(raw)) : EMPTY_CART;                 // broken JSON -> empty cart
  } catch {
    return EMPTY_CART;
  }
}
```

**Captura.** [`07_carrito_contador.png`](evidencias/lab14/07_carrito_contador.png) («Carrito 3» y «En el carrito: N» en las tarjetas) y [`09_carrito_tras_recargar.png`](evidencias/lab14/09_carrito_tras_recargar.png).

**Explicación.** El proveedor está en lo alto del árbol, así **todas las pantallas comparten el mismo carrito**; el reducer concentra las reglas (sin superar el stock, mínimo 1); `localStorage` lo hace sobrevivir a la recarga. El total se suma en céntimos para evitar errores de coma flotante. Ver la justificación completa en el [README, 14.4](../README.md#144-dónde-vive-el-carrito-y-por-qué-ahí).

**Casos de prueba.** Reducer: agregar, sumar sin duplicar, límite de stock, agotado, cantidades inválidas, refresco de precio y stock, `setQuantity` con mínimo 1, `remove`, `clear`, totales sin deriva; `sanitizeCart` con datos rotos y duplicados. Contexto: guardado en cada cambio, **desmontar y volver a montar conserva el carrito**, JSON roto ignorado, almacenamiento bloqueado, otra pestaña, `useCart` fuera del proveedor. App: agregar desde la tarjeta y desde el detalle y ver el mismo carrito en la cabecera, el detalle y el catálogo.

## Paso 9 — Página del carrito

**Qué se hizo.** `pages/CartPage` en `/carrito`: líneas con imagen, nombre, precio unitario, cantidad editable, subtotal y «Quitar»; total; estado vacío; aviso de total provisional.

**Código relevante** — [`frontend/src/pages/CartPage/CartPage.jsx`](../frontend/src/pages/CartPage/CartPage.jsx):

```jsx
const handleChange = (event) => {
  const number = Number.parseInt(event.target.value, 10);
  if (Number.isInteger(number) && number >= 1) {
    onQuantity(productId, number);   // the reducer limits it to the stock
    setDraft(null);
  } else {
    setDraft(event.target.value);    // empty while typing; restored on blur
  }
};
```

```jsx
<p className="cart-page__notice" role="note">
  <strong>Este total es PROVISIONAL.</strong> Se calcula con los precios que viste en el catálogo; el
  servidor vuelve a comprobar precios y existencias y confirma el total definitivo al crear el pedido.
</p>
```

**Captura.** [`08_carrito.png`](evidencias/lab14/08_carrito.png) y [`13_carrito_movil.png`](evidencias/lab14/13_carrito_movil.png).

**Explicación.** El campo de cantidad se puede vaciar mientras se escribe sin tocar el carrito; si se deja vacío vuelve a la cantidad anterior. Los botones − y + respetan 1 y el stock. El aviso deja claro que el cliente **no** decide el precio final.

**Casos de prueba.** Estado vacío, una línea por producto con todos sus datos, subtotales y total, aviso PROVISIONAL, editar escribiendo, tope de stock al escribir, campo vacío restaurado, − y + con sus límites, quitar hasta vaciar, vaciar todo.

## Paso 10 — API de pedidos y confirmación desde el carrito

### 10a · Servidor (`b21768f`)

**Qué se hizo.** `OrderItemSerializer`, `OrderSerializer`, `services.place_order`, `OrderViewSet` (list, retrieve, create) y la ruta `/api/orders/`.

**Código relevante** — [`backend/orders/services.py`](../backend/orders/services.py) y [`views.py`](../backend/orders/views.py):

```python
def place_order(user, lines):
    with transaction.atomic():
        ids = sorted({product_id for product_id, _ in lines})
        products = {p.pk: p for p in Product.objects.select_for_update().filter(pk__in=ids).order_by('pk')}
        problems = [...]                       # one message per product that falls short
        if problems:
            raise InsufficientStock(problems)  # nothing is written
        order = Order.objects.create(user=user, status=Order.Status.PENDING, total=Decimal('0.00'))
        for product_id, quantity in lines:
            product = products[product_id]
            item = OrderItem(order=order, product=product, quantity=quantity, unit_price=product.price)
            total += item.subtotal
            Product.objects.filter(pk=product_id).update(stock=F('stock') - quantity)
        OrderItem.objects.bulk_create(items)
        order.total = total
        order.save(update_fields=['total'])
    return order
```

```python
class OrderViewSet(mixins.ListModelMixin, mixins.RetrieveModelMixin, mixins.CreateModelMixin,
                   viewsets.GenericViewSet):
    permission_classes = [IsAuthenticated]

    def get_queryset(self):
        return (Order.objects.filter(user=self.request.user)          # another user's order -> 404
                .prefetch_related(Prefetch('items', queryset=OrderItem.objects.select_related('product'))))
```

**Captura.** [`02_api_orders_401.png`](evidencias/lab14/02_api_orders_401.png) y [`19_api_ultima_unidad.txt`](evidencias/lab14/19_api_ultima_unidad.txt).

**Explicación.** El serializador de escritura solo acepta `product_id` y `quantity` (al menos una línea, sin repetidos, cantidad ≥ 1); `unit_price`, `subtotal`, `total` y `status` son de solo lectura, así que lo que mande el cliente se ignora. El stock se descuenta al crear el pedido y dentro de una transacción con los productos bloqueados (ver [README, 14.6](../README.md#146-por-qué-el-stock-se-descuenta-al-crear-el-pedido)).

**Casos de prueba** ([`orders/test_api.py`](../backend/orders/test_api.py), 19): pedido correcto con sus líneas, total calculado por el servidor, stock descontado, precio, total y estado del cliente ignorados, precio de compra conservado, stock insuficiente → `409` sin ningún cambio, un mensaje por producto, la última unidad dos veces, sin líneas, repetidos, cantidad < 1, producto inexistente, sin sesión `401`, con token, `405` al editar o borrar, listado solo propio y del más reciente, consultas fijas, pedido ajeno `404`.

### 10b · Cliente (`6973684`)

**Qué se hizo.** `services/orderService.js` (`create`, `list`), «Confirmar pedido» en el carrito, `pages/MyOrdersPage` y vaciado del carrito al pulsar «Salir».

**Código relevante** — [`orderService.js`](../frontend/src/services/orderService.js) y [`CartPage.jsx`](../frontend/src/pages/CartPage/CartPage.jsx):

```js
async create(lines) {
  const items = lines.map(({ productId, quantity }) => ({ product_id: productId, quantity }));
  return (await apiClient.post('/orders/', { items })).data;   // no price leaves the browser
},
```

```jsx
const handleConfirm = async () => {
  if (!isAuthenticated) { navigate('/ingresar?next=%2Fcarrito'); return; }
  setIsSubmitting(true);
  try {
    const order = await orderService.create(items);
    clear();
    navigate('/mis-pedidos', { state: { createdOrder: { id: order.id, total: order.total } } });
  } catch (err) {
    setFailure({ items, error: parseApiError(err) });   // 409: messages per product, cart kept
    setIsSubmitting(false);
  }
};
```

**Captura.** [`11_pedido_creado.png`](evidencias/lab14/11_pedido_creado.png) y [`12_mis_pedidos.png`](evidencias/lab14/12_mis_pedidos.png).

**Explicación.** El aviso tras crear el pedido muestra el **total confirmado por el servidor**, no el provisional del carrito. Un `409` muestra el mensaje general y el de cada producto (arriba y en su línea) y desaparece en cuanto se edita el carrito. «Mis pedidos» tiene los tres estados de la petición (carga, error con Reintentar, datos) y el vacío.

**Casos de prueba.** Sin sesión lleva a `/ingresar?next=/carrito` sin tocar el carrito; éxito vacía el carrito y llega con el número y el total; botón deshabilitado mientras envía; `409` con mensajes por producto y carrito conservado; mensajes que desaparecen al editar; red caída; sesión caducada. Mis pedidos: carga, líneas y total, vacío, error y reintento, aviso del pedido creado, paginación en la URL. App: compra completa con ingreso a mitad de camino y «Salir» vacía el carrito.

## Paso 11 — Caso de la última unidad

**Qué se hizo.** Con «Audífonos Bluetooth» en stock 1, dos compradores con el producto en el carrito confirmaron uno después del otro (capturas manuales). Además se repitió el caso contra la API con una copia temporal de la base de datos.

**Código relevante.** El de `place_order` (paso 10a) y el mensaje:

```python
def stock_message(name, available):
    if available <= 0:
        return f'No quedan unidades de {name}.'
    if available == 1:
        return f'Solo queda 1 unidad de {name}.'
    return f'Solo quedan {available} unidades de {name}.'
```

**Captura.** [`paso11_01`](evidencias/lab14/manual/paso11_01_comprador1_pedido_creado.png) (comprador 1: pedido #1, S/ 399.00), [`paso11_02`](evidencias/lab14/manual/paso11_02_comprador2_sin_stock.png) (comprador 2: `409` y carrito conservado), [`paso11_03`](evidencias/lab14/manual/paso11_03_respuesta_api_409.png) (cuerpo del `409`), [`paso11_04a`](evidencias/lab14/manual/paso11_04a_admin_stock_0.png) y [`paso11_04b`](evidencias/lab14/manual/paso11_04b_admin_un_pedido.png) (stock 0 y un solo pedido), [`19_api_ultima_unidad.txt`](evidencias/lab14/19_api_ultima_unidad.txt) (`201` y luego `409`, stock final 0).

**Explicación.** El primer pedido reserva la unidad al crearse; el segundo encuentra stock 0 dentro de la transacción y recibe `409` sin que se escriba nada. La interfaz no pierde el carrito del segundo comprador y le explica qué producto falló.

**Casos de prueba.** `test_buying_the_last_unit_then_nothing_is_left`, `test_insufficient_stock_returns_409_and_changes_nothing`, `test_409_lists_a_message_per_product` y, en el cliente, `shows the 409 messages per product and keeps the cart`.

## Paso 12 — Evidencias y corrección visual del carrito

**Qué se hizo.** Capturas 01–13 con Playwright (`npx -y playwright`, sin añadirlo a `package.json`) y salidas 14–19. Al revisarlas se corrigió el diseño de las líneas del carrito (`7e754c2`).

**Código relevante** — [`CartPage.css`](../frontend/src/pages/CartPage/CartPage.css):

```css
.cart-line {
  /* Fixed widths so the columns line up from one line to the next. */
  grid-template-columns: 96px minmax(0, 1fr) 140px 100px 72px;
  grid-template-areas: 'media info quantity subtotal remove';
}

@media (max-width: 820px) {
  .cart-line {
    grid-template-columns: 72px minmax(0, 1fr);
    grid-template-areas: 'media info' 'quantity quantity' 'subtotal remove';
  }
}
```

**Captura.** Todas las de [`docs/evidencias/lab14/`](evidencias/lab14); la corrección se ve en [`08_carrito.png`](evidencias/lab14/08_carrito.png) (columnas alineadas) y [`13_carrito_movil.png`](evidencias/lab14/13_carrito_movil.png) (antes el botón «+» quedaba debajo del subtotal).

**Explicación.** Para no usar cuentas reales, Django se arrancó en el puerto 8001 sobre una **copia** de `db.sqlite3` y Vite en el 5174; en la copia se creó `demo` con una contraseña aleatoria que solo vivió en una variable de entorno. Al terminar se borró la copia y se comprobó que la base real no tiene ese usuario. En las capturas manuales de Postman se tapó el valor del token.

**Casos de prueba.** Tras la corrección: 280 pruebas de Vitest, lint y build en verde.

## Paso 13 — Documentación y entrega

**Qué se hizo.** Sección del Lab 14 al inicio del [README](../README.md) (diagrama, API, tabla servidor/cliente, carrito, identidad, stock, última unidad, cómo levantarlo, pruebas y capturas), insignia de CI apuntando a `faridchz16/Lab14-Ecommerce`, nota en la sección del Lab 13 sobre lo que cambió y este entregable. Después: todas las pruebas y `git push -u origin main`.

**Captura.** [`14_django_tests.txt`](evidencias/lab14/14_django_tests.txt) · [`15_npm_test.txt`](evidencias/lab14/15_npm_test.txt) · [`16_lint.txt`](evidencias/lab14/16_lint.txt) · [`17_build.txt`](evidencias/lab14/17_build.txt) · [`18_estructura.txt`](evidencias/lab14/18_estructura.txt).

**Explicación.** Los usuarios de prueba no aparecen en la documentación: se crean en el admin con credenciales que solo conoce quien los crea.

## Resumen de pruebas

| Lado | Total | Del Lab 14 |
|---|---|---|
| Django (`python manage.py test`) | **164** | `orders` 47 · `accounts` 20 · catálogo +3 por la nueva política (31 en `catalog/test_api.py`) |
| Vitest (`npm test`) | **280** en 30 archivos | carrito 38 · sesión 26 · ingreso, rutas y app 34 · carrito, pedidos y detalle 28 · servicios y utilidades nuevos 16 · tarjeta, cabecera y catálogo ampliados |
| ESLint (`npm run lint`) | sin errores | — |
| Build (`npm run build`) | correcto | — |
