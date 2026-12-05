# Lab 14 — Tienda en línea: pedidos, ingreso, carrito y mis pedidos

[![CI](https://github.com/faridchz16/Lab14-Ecommerce/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/faridchz16/Lab14-Ecommerce/actions/workflows/ci.yml)

**Curso:** Desarrollo de Aplicaciones Empresariales (4-C24-A) · **Semana:** 14 · **Docente:** Michael Montgomery Rosell
**Alumno:** Farid Chávez Campos · Continúa el proyecto del Lab 13 (y del Lab 12) con todo su historial; su documentación sigue más abajo.

El laboratorio convierte el catálogo del Lab 13 en una tienda que se puede usar: el backend suma las apps `orders` (pedidos y sus líneas) y `accounts` (ingreso por token), y el cliente React suma la pantalla de ingreso, la sesión, las rutas protegidas, el carrito y «Mis pedidos». **El catálogo del Lab 13 y los cuestionarios del Lab 12 siguen funcionando**: todas sus pruebas pasan.

| Carpeta | Qué se añadió | Dirección en desarrollo |
|---|---|---|
| [`backend/orders`](backend/orders) | `Order` y `OrderItem`, admin con las líneas dentro del pedido, API `/api/orders/` y `services.place_order` | `http://127.0.0.1:8000/api/orders/` |
| [`backend/accounts`](backend/accounts) | `LoginView`, `LogoutView`, `MeView` y `UserSerializer` | `http://127.0.0.1:8000/api/auth/` |
| [`frontend/src`](frontend/src) | `AuthContext`, `CartContext`, `ProtectedRoute`, `authService`, `orderService` y las páginas de ingreso, detalle, carrito y mis pedidos | `http://localhost:5173/catalogo` |

Índice: [Modelo](#141-modelo-de-pedidos) · [API](#142-api-nueva) · [Servidor y cliente](#143-tabla-servidor--cliente) · [Carrito](#144-dónde-vive-el-carrito-y-por-qué-ahí) · [Identidad](#145-dónde-vive-la-identidad) · [Stock](#146-por-qué-el-stock-se-descuenta-al-crear-el-pedido) · [Última unidad](#147-caso-de-la-última-unidad) · [Cómo levantarlo](#148-cómo-levantar-los-dos-lados-powershell) · [Pruebas](#149-pruebas) · [Capturas](#1410-capturas) · Entregable paso a paso: [`docs/ENTREGABLE_LAB14.md`](docs/ENTREGABLE_LAB14.md) · [Lab 13](#lab-13--tienda-en-línea-catálogo-de-productos-con-django-y-react) · [Lab 12](#lab-12--ajax-y-servicios-web-react--axios-consumiendo-la-api-de-django)

## 14.1 Modelo de pedidos

```mermaid
erDiagram
    USER ||--o{ ORDER : "orders (CASCADE)"
    ORDER ||--|{ ORDER_ITEM : "items (CASCADE)"
    PRODUCT ||--o{ ORDER_ITEM : "order_items (PROTECT)"
    CATEGORY ||--o{ PRODUCT : "products (PROTECT)"
    USER ||--o| TOKEN : "auth_token (DRF)"
    USER {
        int id PK
        varchar username UK
        varchar first_name
        bool is_staff
        bool is_active
    }
    ORDER {
        bigint id PK
        int user_id FK "settings.AUTH_USER_MODEL"
        datetime created_at "auto_now_add · orden: más reciente primero"
        varchar status "pending | paid | shipped | cancelled (default pending)"
        decimal total "10,2 · lo calcula el servidor · CHECK >= 0"
    }
    ORDER_ITEM {
        bigint id PK
        bigint order_id FK
        bigint product_id FK
        int quantity "PositiveInteger · CHECK >= 1"
        decimal unit_price "10,2 · precio del momento de la compra"
    }
    PRODUCT {
        bigint id PK
        bigint category_id FK
        varchar name
        decimal price "10,2"
        int stock "se descuenta al crear el pedido"
    }
```

- `OrderItem.subtotal` es una **propiedad** (`unit_price × quantity`), no una columna: no puede quedar desincronizada.
- `unit_price` **copia el precio** al comprar; si el producto cambia de precio después, los pedidos antiguos no cambian (lo prueban `test_unit_price_keeps_purchase_price` y `test_unit_price_keeps_the_price_of_the_purchase`).
- `PROTECT` en `OrderItem.product`: un producto que aparece en un pedido no se puede borrar, así el historial nunca queda con líneas rotas.
- En el admin, el pedido lista id, usuario, fecha, estado, número de líneas y total, filtra por estado y fecha, busca por usuario y muestra sus líneas como **`TabularInline`** con producto, cantidad, precio unitario y subtotal ([captura 01](docs/evidencias/lab14/01_admin_pedido_con_lineas.png)).

## 14.2 API nueva

| Método | Ruta | Qué hace | Quién puede | Respuestas |
|---|---|---|---|---|
| `POST` | `/api/auth/login/` | Valida `{username, password}` con `authenticate()` y devuelve `{token, user}` (`Token.objects.get_or_create`) | Cualquiera | `200` · `400` si falta un campo · `401` «Usuario o contraseña incorrectos, o la cuenta está desactivada.» |
| `POST` | `/api/auth/logout/` | Borra el token del usuario | Con token | `204` · `401` |
| `GET` | `/api/auth/me/` | Devuelve `{id, username, first_name, last_name, email, is_staff, is_profe}` | Con token | `200` · `401` |
| `GET` | `/api/orders/` | Pedidos **del usuario** con sus líneas, del más reciente al más antiguo (10 por página) | Con token | `200` · `401` |
| `POST` | `/api/orders/` | Crea un pedido con `{items: [{product_id, quantity}]}`; **ignora** cualquier precio, total o estado enviado | Con token | `201` pedido · `400` (sin líneas, producto repetido o inexistente, cantidad < 1) · `401` · `409` sin existencias |
| `GET` | `/api/orders/{id}/` | Detalle de un pedido propio | Con token, solo el dueño | `200` · `401` · `404` si es de otro usuario |
| `PUT` / `PATCH` / `DELETE` | `/api/orders/{id}/` | — | Nadie | `405` |
| `POST` / `PUT` / `PATCH` / `DELETE` | `/api/products/…`, `/api/categories/…` | Escritura del catálogo (Lab 13) | **Solo profe o staff** (`CatalogPermission`) | `401` sin token · `403` comprador o agente |

Respuesta `409` de `POST /api/orders/` (no se crea ni descuenta nada):

```json
{
  "detail": "No hay existencias suficientes para completar el pedido.",
  "items": [
    { "product_id": 5, "name": "Teclado Mecánico", "requested": 1, "available": 0,
      "message": "No quedan unidades de Teclado Mecánico." }
  ]
}
```

Un pedido ajeno responde **`404` y no `403`**: el `queryset` ya está filtrado por `request.user`, así que para la API ese pedido no existe y ni siquiera se revela que el id está ocupado.

## 14.3 Tabla servidor / cliente

| Pieza | Django (servidor) | React (cliente) |
|---|---|---|
| **Modelos** | `Order` y `OrderItem` con `CheckConstraint` (total ≥ 0, cantidad ≥ 1, precio ≥ 0); son la fuente de verdad. | No guarda pedidos: los pide a la API y los muestra. |
| **Admin** | `OrderAdmin` con filtros, búsqueda y `OrderItemInline`; ahí el personal cambia el estado. | — |
| **Login** | `LoginView` comprueba la contraseña con `authenticate()` y decide `200`/`400`/`401`. | `LoginPage` (`/ingresar`): formulario controlado, botón deshabilitado al enviar y vuelta a `?next=` (solo rutas internas). |
| **Token** | Lo crea en el login, lo valida en cada petición (`TokenAuthentication`) y lo borra en el logout. | Lo guarda en `services/session.js` + `localStorage`; `apiClient` lo envía en `Authorization: Token …` y un `401` cierra la sesión. |
| **Rutas protegidas** | `IsAuthenticated` en pedidos y `CatalogPermission` en el catálogo: **la regla real**. | `ProtectedRoute` redirige a `/ingresar?next=…` y oculta botones a quien no es profe o staff: **solo comodidad**, nunca seguridad. |
| **Carrito** | No sabe nada del carrito. | `CartContext` + `useReducer`, persistido en `localStorage`; limita cantidades al stock conocido y muestra un total **provisional**. |
| **Pedido** | `place_order`: bloquea los productos, comprueba el stock, fija `unit_price`, calcula el total, descuenta el stock y crea el pedido `pending`, todo en una transacción; `409` si falta stock. | Envía solo `product_id` y `quantity`; si sale bien vacía el carrito y muestra el total **confirmado por el servidor**; si hay `409`, explica cada producto y conserva el carrito. |
| **Mis pedidos** | Filtra por `request.user` y trae las líneas con `prefetch_related` (3 consultas fijas). | `MyOrdersPage` (`/mis-pedidos`): carga, error con Reintentar, vacío y datos, con paginación en la URL. |

## 14.4 Dónde vive el carrito y por qué ahí

**En `CartContext`, con `useReducer`, montado en lo alto del árbol** ([`App.jsx`](frontend/src/App.jsx): `AuthProvider` → `CartProvider` → rutas).

- **Lo alto del árbol** hace que todas las pantallas compartan **el mismo carrito**: la tarjeta del catálogo, el detalle, la cabecera con el contador y `/carrito` leen y escriben el mismo estado. Si cada pantalla tuviera su propio `useState`, al cambiar de ruta el carrito se perdería o habría copias distintas (lo comprueba `App.test.jsx › one cart for every screen`).
- **`useReducer`** reúne todas las reglas en una función pura ([`cartReducer.js`](frontend/src/context/cartReducer.js)): `add`, `setQuantity`, `remove` y `clear`, sin superar nunca el stock y sin cantidades menores que 1. Al ser pura se prueba sin React (30 pruebas).
- **`localStorage`** guarda el carrito en cada cambio y lo recupera al cargar, así **sobrevive a la recarga** (captura 09). El JSON se valida al leerlo: si está roto o tiene líneas inválidas, se ignora sin romper la app. También se sincroniza entre pestañas con el evento `storage`.
- **Por qué no en el servidor:** el carrito es un borrador que cambia a cada clic; guardarlo en Django costaría una petición por clic y obligaría a tener sesión para empezar a comprar. Un visitante sin cuenta puede llenar el carrito y solo se le pide ingresar al confirmar.
- **Por qué no en cada pantalla:** se perdería al navegar y la cabecera no podría contar las unidades.
- **Qué no decide el carrito:** el precio y el stock que guarda son los que vio el usuario. Por eso el total es **PROVISIONAL** y el aviso lo dice; el servidor recalcula todo al crear el pedido.
- **Al pulsar «Salir» se vacía**, para que el siguiente usuario del mismo navegador no vea el carrito del anterior.

## 14.5 Dónde vive la identidad

- **En el servidor**, el usuario es `django.contrib.auth.User` y la prueba de identidad es el **token DRF** (tabla `authtoken_token`). Cada petición se autentica con `TokenAuthentication`; los permisos (`IsAuthenticated`, `CatalogPermission`) y el filtro `user=request.user` se deciden ahí.
- **En el cliente**, `{user, token}` vive en [`services/session.js`](frontend/src/services/session.js) (memoria + `localStorage`) y `AuthContext` lo expone con `useSyncExternalStore`. Vive fuera de React para que `apiClient` pueda leer el token sin depender de un componente.
- Al recargar se recupera de `localStorage` y se hace **una sola** comprobación con `/api/auth/me/` al arrancar (no en cada pantalla). Si el servidor responde `401` en cualquier petición hecha con ese token, `apiClient` cierra la sesión.
- `is_staff` / `is_profe` del cliente solo sirven para **mostrar u ocultar** botones; quien de verdad decide es el servidor (`403`).

## 14.6 Por qué el stock se descuenta al crear el pedido

Se descuenta **al crear el pedido** (`pending`) y no al pagarlo:

- **Reserva lo que el cliente ya compró.** Si se descontara al pagar, entre crear el pedido y pagarlo otro cliente podría comprar la misma unidad y habría dos pedidos para una sola unidad física: alguien recibiría un «lo sentimos» después de haber comprado.
- **El `409` llega en el momento útil:** cuando el cliente todavía está en el carrito y puede cambiar la cantidad, no después de pagar.
- **El laboratorio no tiene pasarela de pago**; el estado `paid` lo pone el personal desde el admin. Descontar al pagar dejaría el stock sin control durante toda la vida del pedido.
- El costo es que un pedido abandonado deja unidades reservadas. La solución habitual sería **devolver el stock al cancelar** (`cancelled`) o cancelar automáticamente los `pending` antiguos; queda como mejora.

**Si dos pedidos llegan a la vez.** Comprobar el stock y luego restarlo son dos pasos; dos peticiones simultáneas podrían leer las dos «queda 1» y vender dos. Hay dos formas de evitarlo:

1. **Lo que ya se usa** ([`orders/services.py`](backend/orders/services.py)): `transaction.atomic()` + `select_for_update()`. Los productos del pedido se bloquean (en orden de id, para que dos pedidos no se esperen en orden opuesto); la segunda petición espera a que termine la primera y entonces ya ve el stock actualizado. Si cualquier producto no alcanza, se lanza `InsufficientStock` y la transacción no escribe nada.

   ```python
   with transaction.atomic():
       products = {p.pk: p for p in Product.objects.select_for_update().filter(pk__in=ids).order_by('pk')}
       # ... check every line, raise InsufficientStock if any falls short ...
       Product.objects.filter(pk=product_id).update(stock=F('stock') - quantity)
   ```

2. **Una actualización condicional con `F()`**, sin bloqueo previo: la base de datos resta solo si alcanza, en una única sentencia atómica.

   ```python
   updated = Product.objects.filter(pk=product_id, stock__gte=quantity).update(stock=F('stock') - quantity)
   if updated == 0:
       raise InsufficientStock(...)  # dentro de transaction.atomic() para deshacer las líneas anteriores
   ```

> En SQLite (desarrollo) `select_for_update()` no bloquea filas sueltas, pero SQLite ya ejecuta las escrituras de una en una; en PostgreSQL o MySQL el bloqueo de fila es real. Además, `F('stock') - quantity` hace la resta en la base de datos y no en Python.

## 14.7 Caso de la última unidad

**Prueba manual** (dos compradores en dos navegadores, «Audífonos Bluetooth» con stock 1, ambos con el producto en el carrito):

| | Qué pasó | Captura |
|---|---|---|
| Comprador 1 confirma | `201`: pedido #1 creado, total confirmado `S/ 399.00` | [paso11_01](docs/evidencias/lab14/manual/paso11_01_comprador1_pedido_creado.png) |
| Comprador 2 confirma después | `409`: la interfaz muestra «No se creó el pedido. No hay existencias suficientes…» y «No quedan unidades de Audífonos Bluetooth.» arriba y en la propia línea; **el carrito se conserva** | [paso11_02](docs/evidencias/lab14/manual/paso11_02_comprador2_sin_stock.png) · [respuesta 409](docs/evidencias/lab14/manual/paso11_03_respuesta_api_409.png) |
| Admin | Stock en `0` y **un solo** pedido | [paso11_04a](docs/evidencias/lab14/manual/paso11_04a_admin_stock_0.png) · [paso11_04b](docs/evidencias/lab14/manual/paso11_04b_admin_un_pedido.png) |

**Prueba con la API** ([`19_api_ultima_unidad.txt`](docs/evidencias/lab14/19_api_ultima_unidad.txt), sobre una copia temporal de la base de datos con un usuario `demo` creado solo en ella): con «Teclado Mecánico» en stock 1, el primer `POST /api/orders/` responde **`201 Created`** (total `249.00` calculado por el servidor) y el segundo **`409 Conflict`** con `"No quedan unidades de Teclado Mecánico."`; el stock final es `0`. Las pruebas automáticas cubren el mismo caso (`test_buying_the_last_unit_then_nothing_is_left`, `test_insufficient_stock_returns_409_and_changes_nothing`).

<img src="docs/evidencias/lab14/manual/paso11_02_comprador2_sin_stock.png" alt="Comprador 2 recibe 409: no quedan unidades" width="900">

## 14.8 Cómo levantar los dos lados (PowerShell)

Requisitos: Python 3.12+, Node.js 22.12+ y Git. Dos terminales de PowerShell.

**Terminal 1 — backend**

```powershell
cd backend
python -m venv .venv
.venv\Scripts\Activate.ps1
pip install -r requirements.txt
Copy-Item .env.example .env
# Genera una clave y pégala en DJANGO_SECRET_KEY dentro de backend\.env:
python -c "from django.core.management.utils import get_random_secret_key as k; print(k())"
python manage.py migrate              # crea también las tablas de orders
python manage.py seed_quiz            # datos del Lab 12 (cuestionarios)
python manage.py seed_catalog         # 3 categorías y 9 productos con imagen
python manage.py createsuperuser      # tu cuenta del admin; pide la contraseña en la terminal
python manage.py runserver 127.0.0.1:8000
```

**Usuarios de prueba:** no hay ninguno en el código ni en este README. Se crean en el admin (`http://127.0.0.1:8000/admin/` → Usuarios → Añadir): un **comprador** (sin permisos) y, si se quiere gestionar el catálogo desde React, un usuario **staff** o del grupo `profe`.

**Terminal 2 — frontend**

```powershell
cd frontend
npm install
Copy-Item .env.example .env.local     # solo VITE_API_URL=http://127.0.0.1:8000/api
npm run dev                           # http://localhost:5173/catalogo
```

Ya no hay `VITE_API_TOKEN`: el token se obtiene al ingresar en `/ingresar`. `backend/.env` y `frontend/.env.local` siguen fuera de git.

## 14.9 Pruebas

```powershell
cd backend;  python manage.py test     # 164 pruebas
cd frontend; npm test                  # 280 pruebas en 30 archivos
cd frontend; npm run lint
cd frontend; npm run build
```

| Archivo | Pruebas | Qué cubre |
|---|---|---|
| `orders/tests.py` | 28 | Modelos (estado por defecto, `subtotal`, precio de compra, `CHECK`, `CASCADE`/`PROTECT`, orden) y admin (filtros, búsqueda, inline, alta con líneas) |
| `orders/test_api.py` | 19 | Pedido correcto, total del servidor, stock descontado, precio del cliente ignorado, `409` sin cambios, última unidad, `400`, `401`, `405`, aislamiento entre usuarios (`404`), consultas fijas |
| `accounts/tests.py` | 20 | Login (éxito, credenciales incorrectas, campos vacíos, usuario inactivo, token reutilizado), `me`, `logout` y rutas `/api/auth/` |
| `catalog/test_api.py` | 31 | Las del Lab 13 + comprador y agente solo leen, staff escribe |
| `context/cartReducer.test.js` · `CartContext.test.jsx` | 38 | Reducer, límites de stock, totales en céntimos, persistencia (desmontar y volver a montar), JSON roto, otra pestaña |
| `context/AuthContext.test.jsx` · `services/session.test.js` · `apiClient.test.js` | 26 | Sesión en estado y `localStorage`, una sola comprobación `/me`, logout, `401` cierra la sesión |
| `LoginPage` · `ProtectedRoute` · `App.test.jsx` | 34 | Formulario, errores, `?next=`, redirecciones, permisos por rol, flujo completo de compra, «Salir» vacía el carrito |
| `CartPage` · `MyOrdersPage` · `ProductDetailPage` | 28 | Líneas, cantidades, total provisional, confirmar (sin sesión, éxito, `409`, red, `401`), estados de mis pedidos |

Salidas completas: [14 Django](docs/evidencias/lab14/14_django_tests.txt) · [15 Vitest](docs/evidencias/lab14/15_npm_test.txt) · [16 lint](docs/evidencias/lab14/16_lint.txt) · [17 build](docs/evidencias/lab14/17_build.txt) · [18 estructura](docs/evidencias/lab14/18_estructura.txt). GitHub Actions ([`ci.yml`](.github/workflows/ci.yml)) repite las pruebas en cada `push` a `main`.

## 14.10 Capturas

Tomadas con Playwright (`npx -y playwright`, sin añadirlo al proyecto) sobre Django y Vite reales, con una **copia temporal** de la base de datos y un usuario `demo` con contraseña aleatoria que solo existió en esa copia (borrada al terminar). Las etiquetas oscuras que empiezan por «Evidencia:» se añadieron a la captura para explicarla.

| | |
|---|---|
| **01 · Admin: pedido con sus líneas** (inline)<br>![Admin](docs/evidencias/lab14/01_admin_pedido_con_lineas.png) | **02 · API: `/api/orders/` sin sesión → `401`**<br>![401](docs/evidencias/lab14/02_api_orders_401.png) |
| **03 · Ingreso** (`/ingresar`)<br>![Login](docs/evidencias/lab14/03_login.png) | **04 · Credenciales incorrectas**<br>![Login error](docs/evidencias/lab14/04_login_error.png) |
| **05 · Cabecera con usuario** («Hola, Demo» y Salir)<br>![Cabecera](docs/evidencias/lab14/05_cabecera_con_usuario.png) | **06 · Detalle de producto** con «Agregar al carrito»<br>![Detalle](docs/evidencias/lab14/06_detalle_producto.png) |
| **07 · Contador del carrito** en la cabecera<br>![Contador](docs/evidencias/lab14/07_carrito_contador.png) | **08 · Carrito** con el aviso de total PROVISIONAL<br>![Carrito](docs/evidencias/lab14/08_carrito.png) |
| **09 · Carrito tras recargar** (localStorage)<br>![Recarga](docs/evidencias/lab14/09_carrito_tras_recargar.png) | **10 · Ruta protegida** redirige a `/ingresar?next=/mis-pedidos`<br>![Protegida](docs/evidencias/lab14/10_ruta_protegida_redirige.png) |
| **11 · Pedido creado** con el total confirmado por el servidor<br>![Creado](docs/evidencias/lab14/11_pedido_creado.png) | **12 · Mis pedidos**<br>![Mis pedidos](docs/evidencias/lab14/12_mis_pedidos.png) |
| **13 · Carrito en móvil** (390 px)<br><img src="docs/evidencias/lab14/13_carrito_movil.png" alt="Carrito en móvil" width="260"> | **14–19 · Salidas**: [Django](docs/evidencias/lab14/14_django_tests.txt), [Vitest](docs/evidencias/lab14/15_npm_test.txt), [lint](docs/evidencias/lab14/16_lint.txt), [build](docs/evidencias/lab14/17_build.txt), [estructura](docs/evidencias/lab14/18_estructura.txt), [última unidad](docs/evidencias/lab14/19_api_ultima_unidad.txt) |

**Capturas manuales** ([`docs/evidencias/lab14/manual/`](docs/evidencias/lab14/manual)): Postman — [login correcto](docs/evidencias/lab14/manual/postman_01b_login_ok_respuesta.png), [login incorrecto](docs/evidencias/lab14/manual/postman_02_login_incorrecto.png), [campos vacíos](docs/evidencias/lab14/manual/postman_03_campos_vacios.png), [`/me` con token](docs/evidencias/lab14/manual/postman_04_me_con_token.png) (el valor del token está tapado) — y el caso de la última unidad de la sección 14.7.

---

# Lab 13 — Tienda en línea: catálogo de productos con Django y React

> **Nota del Lab 14:** esta sección describe el proyecto al cerrar el Lab 13. Desde el Lab 14 la escritura del catálogo es **solo de profe o staff** (`catalog/permissions.py`, `CatalogPermission`; el grupo `agente` ya solo lee) y **`VITE_API_TOKEN` ya no existe**: el token se obtiene al ingresar en `/ingresar`. Ver [14.2](#142-api-nueva) y [14.8](#148-cómo-levantar-los-dos-lados-powershell).

**Curso:** Desarrollo de Aplicaciones Empresariales (4-C24-A) · **Semana:** 13 · **Docente:** Michael Montgomery Rosell
**Alumnos:** Farid Chávez Campos y Jordan Abad Mejía · Parte del proyecto del Lab 12 (Alonso Abad Mejia y Farid Chávez Campos), cuya documentación sigue más abajo.

El laboratorio construye la estructura principal de una tienda en línea **sin romper la aplicación de cuestionarios del Lab 12**: el backend suma la app `catalog` (categorías y productos con imagen) y el cliente React suma el catálogo con filtro por categoría, alta, edición y borrado de productos.

| Carpeta | Qué se añadió | Tecnología | Dirección en desarrollo |
|---|---|---|---|
| [`backend/catalog`](backend/catalog) | Modelos `Category` y `Product`, admin, API REST, comando `seed_catalog` y pruebas | Django 6 · DRF · django-filter · Pillow | `http://127.0.0.1:8000/api/` |
| [`frontend/src`](frontend/src) | Capa `services/`, páginas `CatalogPage` y `ProductFormPage`, hooks y componentes del catálogo | React 19 · Vite · React Router · Axios | `http://localhost:5173/catalogo` |

Índice: [Modelo](#1-modelo-del-catálogo) · [API](#2-api-del-catálogo) · [Servidor y cliente](#3-reparto-entre-servidor-y-cliente) · [Estructura](#4-estructura-de-carpetas) · [Cómo levantarlo](#5-cómo-levantar-los-dos-lados) · [Pruebas](#6-pruebas) · [Capturas](#7-capturas) · [Documentación del Lab 12](#lab-12--ajax-y-servicios-web-react--axios-consumiendo-la-api-de-django) · Entregable paso a paso: [`docs/ENTREGABLE_LAB13.md`](docs/ENTREGABLE_LAB13.md)

## 1. Modelo del catálogo

```mermaid
erDiagram
    CATEGORY ||--o{ PRODUCT : "products (PROTECT)"
    CATEGORY {
        bigint id PK
        varchar name UK "único"
        varchar slug UK "único, se usa en la URL del cliente"
        text description "opcional"
    }
    PRODUCT {
        bigint id PK
        bigint category_id FK "related_name products"
        varchar name
        text description "opcional"
        decimal price "10,2 · validador y CHECK >= 0"
        int stock "PositiveIntegerField >= 0"
        varchar image "ImageField upload_to products/ · opcional"
        datetime created_at "auto_now_add"
    }
```

- Modelos en singular, con `__str__`, `Meta.ordering` (por nombre) y `verbose_name` en español para el admin.
- Una categoría con productos **no se puede borrar** (`on_delete=PROTECT`); la API responde `409 Conflict` en lugar de un `500`.
- El precio negativo se rechaza en tres capas: `MinValueValidator` (formularios), `validate_price` (API) y un `CheckConstraint` en la base de datos.

## 2. API del catálogo

Las rutas se publican con un `DefaultRouter` en [`catalog/urls.py`](backend/catalog/urls.py), junto a las del quiz (`/api/exams/`, `/api/questions/`, `/api/choices/` siguen igual). Paginación propia: **12 por página** (`?page_size=` hasta 48).

| Método | Ruta | Qué hace | Quién puede | Respuesta |
|---|---|---|---|---|
| `GET` | `/api/categories/` | Lista las categorías con `product_count`; `?search=` por nombre | Cualquiera (sin token) | `200` página `{count, next, previous, results}` |
| `POST` | `/api/categories/` | Crea una categoría `{name, slug, description}` | Token de **profe** (o del grupo agente) | `201` categoría · `400` errores por campo |
| `GET` | `/api/categories/{id}/` | Detalle de una categoría | Cualquiera | `200` · `404` |
| `PUT` / `PATCH` | `/api/categories/{id}/` | Modifica una categoría | Token de profe (o agente) | `200` · `400` |
| `DELETE` | `/api/categories/{id}/` | Elimina una categoría **vacía** | Token de profe (el agente recibe `403`) | `204` · `409` si tiene productos |
| `GET` | `/api/products/` | Lista productos **con la categoría anidada**; `?category=<id>`, `?search=`, `?page=`, `?page_size=` | Cualquiera | `200` página (ejemplo abajo) |
| `POST` | `/api/products/` | Crea un producto con `category_id`; JSON o `multipart/form-data` si lleva imagen | Token de profe (o agente) | `201` producto · `400` errores por campo |
| `GET` | `/api/products/{id}/` | Detalle de un producto | Cualquiera | `200` · `404` |
| `PUT` / `PATCH` | `/api/products/{id}/` | Modifica un producto; sin imagen nueva se conserva la actual | Token de profe (o agente) | `200` · `400` |
| `DELETE` | `/api/products/{id}/` | Elimina un producto | Token de profe (el agente recibe `403`) | `204` |

Permisos: es la **misma política del proyecto** (`quiz.permissions.QuizPermission`): lectura pública, escritura con `Authorization: Token <clave>` de profe/staff; el grupo `agente` crea y edita pero nunca borra. Sin token la escritura responde `401`; con un usuario sin grupo, `403`.

Ejemplo de `GET /api/products/?category=3` — la categoría viaja **anidada** en lectura y se escribe con `category_id`:

```json
{
  "count": 3,
  "next": null,
  "previous": null,
  "results": [
    {
      "id": 7,
      "category": {
        "id": 3,
        "name": "Audio",
        "slug": "audio",
        "description": "Audífonos, parlantes y micrófonos.",
        "product_count": 3
      },
      "name": "Audífonos Bluetooth",
      "description": "Cancelación de ruido activa y 30 horas de batería.",
      "price": "399.00",
      "stock": 12,
      "image": "http://127.0.0.1:8000/media/products/audifonos-bluetooth.png",
      "created_at": "2026-11-26T20:21:13.344580-05:00"
    }
  ]
}
```

Errores de validación (`400`), en español y por campo: `{"category_id": ["La categoría es obligatoria."], "price": ["El precio no puede ser negativo."], "stock": ["El stock no puede ser negativo."]}`.

## 3. Reparto entre servidor y cliente

| Django (servidor) | React (cliente) |
|---|---|
| Es la **fuente de verdad**: valida precio, stock, categoría existente e imagen (Pillow comprueba que el archivo sea una imagen de verdad). | Muestra los mensajes `400` bajo cada campo; solo adelanta una comprobación rápida del tipo de archivo. |
| Decide **quién puede** leer o escribir (`QuizPermission`, token DRF). | Envía el token con un interceptor de Axios y explica los `401`/`403`. |
| **Filtra, busca y pagina** (`?category=`, `?search=`, 12 por página). | Guarda la vista en la URL (`/catalogo?categoria=audio&page=2`) y traduce el *slug* legible al `id` que espera la API. |
| Guarda las imágenes en `media/products/` y devuelve su **URL absoluta**. | Construye `FormData` cuando hay imagen y muestra la vista previa local (`URL.createObjectURL`). |
| Calcula `product_count` con agregados (`Count`) y protege las categorías con productos (`409`). | Resuelve carga (esqueleto), datos (cuadrícula), error (con Reintentar) y vacío; confirma el borrado en dos pasos y quita la tarjeta sin recargar. |

**Por qué la categoría viaja anidada.** Cada tarjeta muestra el nombre de su categoría. Si la API devolviera solo `category: 3`, el cliente tendría que hacer una segunda petición (`GET /api/categories/`) y cruzar los datos antes de pintar nada. Con `CategorySerializer(read_only=True)` el listado llega completo en **una sola petición HTTP**, y en el servidor `select_related("category")` trae productos y categorías en **un solo JOIN**: el listado hace siempre **3 consultas SQL** (total, productos con categoría y conteos), tenga 3 o 300 productos (lo comprueban `test_list_runs_a_fixed_number_of_queries` y `test_query_count_does_not_grow_with_products`). Para escribir basta el id (`category_id`, `write_only`), así que el cliente no tiene que reenviar la categoría completa.

**Solo `services/` habla con la API.** Componentes, páginas y hooks no pueden importar `axios` ni `apiClient`: lo impide la regla `no-restricted-imports` de [`eslint.config.js`](frontend/eslint.config.js).

## 4. Estructura de carpetas

Solo lo que añadió o cambió el Lab 13 (el árbol completo está en [`18_estructura.txt`](docs/evidencias/lab13/18_estructura.txt)):

```text
Lab13-Ecommerce/
├── backend/
│   ├── catalog/                       # app nueva
│   │   ├── management/commands/
│   │   │   └── seed_catalog.py        # 3 categorías, 9 productos con PNG generado (idempotente)
│   │   ├── migrations/0001_initial.py
│   │   ├── admin.py                   # filtros, búsqueda, slug prepoblado, vista previa
│   │   ├── models.py                  # Category, Product
│   │   ├── pagination.py              # CatalogPagination (12 por página)
│   │   ├── serializers.py             # categoría anidada en lectura, category_id en escritura
│   │   ├── views.py                   # CategoryViewSet, ProductViewSet
│   │   ├── urls.py                    # /api/categories/, /api/products/
│   │   ├── testing.py                 # utilidades de prueba (MEDIA_ROOT temporal)
│   │   ├── tests.py                   # modelos y seed_catalog
│   │   ├── test_serializers.py
│   │   └── test_api.py
│   ├── config/settings.py             # + catalog, MEDIA_URL, MEDIA_ROOT
│   ├── config/urls.py                 # + catalog.urls y medios en desarrollo
│   └── requirements.txt               # + Pillow
├── frontend/src/
│   ├── services/                      # única capa que habla con la API (antes src/api)
│   │   ├── config.js                  # URL base, token y timeout
│   │   ├── apiClient.js               # instancia de Axios
│   │   ├── productService.js          # list, get, create, update, remove (FormData con imagen)
│   │   ├── categoryService.js         # list, listAll, get, create, update, remove
│   │   ├── examService.js             # servicio del Lab 12
│   │   ├── errors.js                  # parseApiError
│   │   └── requestUtils.js
│   ├── hooks/                         # useProducts, useCategories, useProduct (+ useExams)
│   ├── components/                    # ProductCard, ProductGrid, ProductGridSkeleton, CategoryFilter
│   ├── pages/CatalogPage/             # /catalogo
│   ├── pages/ProductFormPage/         # /catalogo/nuevo y /catalogo/:id/editar
│   └── utils/currency.js              # precio en soles
└── docs/
    ├── ENTREGABLE_LAB13.md
    └── evidencias/lab13/              # capturas 01–13 y salidas 14–18
```

## 5. Cómo levantar los dos lados

Requisitos: Python 3.12+, Node.js 22.12+ y Git. Se usan **dos terminales de PowerShell**.

### 5.1 Backend — terminal 1

```powershell
cd backend
python -m venv .venv
.venv\Scripts\Activate.ps1
pip install -r requirements.txt
Copy-Item .env.example .env
# Genera una clave y pégala en DJANGO_SECRET_KEY dentro de backend\.env:
python -c "from django.core.management.utils import get_random_secret_key as k; print(k())"
python manage.py migrate
python manage.py seed_quiz        # usuarios profe y agente; imprime QUIZ_TOKEN_HUMANO
python manage.py seed_catalog     # 3 categorías y 9 productos con imagen (se puede repetir)
python manage.py runserver 127.0.0.1:8000
```

> `seed_quiz` vuelve a crear los exámenes de ejemplo (borra los existentes). Si ya tienes el usuario `profe`, puedes obtener su token sin tocar los exámenes con `python manage.py drf_create_token profe`.

### 5.2 Frontend — terminal 2

```powershell
cd frontend
npm install
Copy-Item .env.example .env.local
# Edita frontend\.env.local:
#   VITE_API_URL=http://127.0.0.1:8000/api
#   VITE_API_TOKEN=<el QUIZ_TOKEN_HUMANO de profe>
npm run dev                       # http://localhost:5173/catalogo
```

`frontend/.env.local` y `backend/.env` están en `.gitignore`: **el token real nunca se versiona**. Sin token el catálogo se ve igual, pero crear, editar y borrar responden `401`.

### 5.3 Qué origen espera cada lado

| Lado | Espera | Dónde se configura |
|---|---|---|
| **Django** | Peticiones del navegador solo desde `http://localhost:5173` y `http://127.0.0.1:5173` (sin comodín, solo bajo `/api/`). Sirve las imágenes en `http://127.0.0.1:8000/media/` mientras `DEBUG=True`. | `backend/.env` → `DJANGO_CORS_ALLOWED_ORIGINS` |
| **React** | La API en `http://127.0.0.1:8000/api`; Vite se sirve siempre en el puerto `5173` (`strictPort`). | `frontend/.env.local` → `VITE_API_URL`, `VITE_API_TOKEN` |

## 6. Pruebas

```powershell
cd backend;  python manage.py test     # 94 pruebas: 74 del catálogo + 20 del quiz
cd frontend; npm test                  # 124 pruebas: 96 del Lab 13 + 28 del Lab 12
cd frontend; npm run lint              # ESLint, incluida la regla que reserva la API a services/
cd frontend; npm run build
```

| Archivo | Pruebas | Qué cubre |
|---|---|---|
| `catalog/tests.py` | 25 | Unicidad, orden, `__str__`, precio y stock negativos (validación y base de datos), `PROTECT`; `seed_catalog`: cantidades, PNG por categoría, segunda ejecución sin duplicados |
| `catalog/test_serializers.py` | 21 | Categoría anidada, `category_id` obligatorio y existente, URL absoluta de la imagen, subida de imagen, precio y stock |
| `catalog/test_api.py` | 28 | Listado público con la categoría anidada en **3 consultas fijas**, paginación de 12, filtro y búsqueda, crear (JSON y multipart), modificar, borrar, `401`/`403`, `409`, rutas del quiz intactas |
| `services/*.test.js` (sin `errors.test.js` del Lab 12) | 29 | Servicios con `apiClient` simulado; `FormData` cuando hay imagen; `apiClient` real no convierte `FormData` en JSON |
| `CatalogPage.test.jsx` | 33 | Carga, datos, error con reintento, vacío, filtro por categoría y URL compartible, borrado en dos pasos sin recargar y con error |
| `ProductFormPage*.test.jsx` | 20 | Alta y edición: categorías desde la API, vista previa, `FormData`, botón deshabilitado, errores bajo cada campo, producto inexistente |
| `ProductCard.test.jsx` · `currency.test.js` | 14 | Precio en soles, existencias, acciones de la tarjeta |

Las mismas comprobaciones corren en GitHub Actions ([`ci.yml`](.github/workflows/ci.yml)) en cada `push` a `main`. Salidas completas: [14 Django](docs/evidencias/lab13/14_django_tests.txt) · [15 Vitest](docs/evidencias/lab13/15_npm_test.txt) · [16 lint](docs/evidencias/lab13/16_lint.txt) · [17 build](docs/evidencias/lab13/17_build.txt).

## 7. Capturas

Tomadas con Playwright (`npx -y playwright`, sin añadirlo al proyecto) sobre Django y Vite reales. El admin se fotografió con un superusuario creado solo para la captura y eliminado después.

| | |
|---|---|
| **01 · Admin: categorías** con su número de productos<br>![Admin de categorías](docs/evidencias/lab13/01_admin_categorias.png) | **02 · Admin: productos** con vista previa y filtro por categoría<br>![Admin de productos](docs/evidencias/lab13/02_admin_productos_filtros.png) |
| **03 · API: `/api/products/`** con la categoría anidada<br>![API de productos](docs/evidencias/lab13/03_api_productos_anidado.png) | **04 · API: `/api/categories/`** con `product_count`<br>![API de categorías](docs/evidencias/lab13/04_api_categorias.png) |
| **05 · Catálogo cargando** (esqueleto de tarjetas)<br>![Catálogo cargando](docs/evidencias/lab13/05_catalogo_cargando.png) | **06 · Catálogo** con datos<br>![Catálogo](docs/evidencias/lab13/06_catalogo.png) |
| **07 · Filtro por categoría** (`?categoria=audio`)<br>![Filtro](docs/evidencias/lab13/07_filtro_categoria.png) | **08 · Error con Django apagado** y Reintentar<br>![Error](docs/evidencias/lab13/08_catalogo_error.png) |
| **09 · Formulario de alta** con vista previa<br>![Alta](docs/evidencias/lab13/09_formulario_alta.png) | **10 · Producto creado** (aviso y nueva tarjeta)<br>![Creado](docs/evidencias/lab13/10_producto_creado.png) |
| **11 · Editar producto** (imagen actual conservada)<br>![Editar](docs/evidencias/lab13/11_editar_producto.png) | **12 · Producto borrado** sin recargar la página<br>![Borrado](docs/evidencias/lab13/12_producto_borrado.png) |
| **13 · Catálogo en móvil** (390 px)<br><img src="docs/evidencias/lab13/13_catalogo_movil.png" alt="Catálogo en móvil" width="260"> | **14–18 · Salidas**: [pruebas Django](docs/evidencias/lab13/14_django_tests.txt), [Vitest](docs/evidencias/lab13/15_npm_test.txt), [lint](docs/evidencias/lab13/16_lint.txt), [build](docs/evidencias/lab13/17_build.txt), [estructura](docs/evidencias/lab13/18_estructura.txt) |

---

# Lab 12 — Ajax y Servicios Web: React + Axios consumiendo la API de Django

> Documentación del Lab 12 tal como se entregó; las rutas `src/api/…` ahora viven en `src/services/` (ver Lab 13). Las cifras de pruebas de esta sección son las del Lab 12.

**Curso:** Desarrollo de Aplicaciones Empresariales (4-C24-A) · **Semana:** 12 · **Docente:** Michael Montgomery Rosell
**Alumno:** Alonso Abad Mejia y Farid Chávez Campos

Este repositorio contiene **los dos lados** del laboratorio:

| Carpeta | Qué es | Tecnología | Dirección en desarrollo |
|---|---|---|---|
| [`backend/`](backend) | API REST de cuestionarios del Lab 08 (Exam, Question, Choice) con **CORS habilitado** | Django 6 · Django REST Framework · django-cors-headers | `http://127.0.0.1:8000` |
| [`frontend/`](frontend) | Cliente SPA que **lista, crea y elimina** exámenes con Axios y resuelve los estados de **carga, datos y error** | React 19 · Vite · React Router · Axios | `http://localhost:5173` |

---

## 1. Arquitectura

```mermaid
flowchart LR
    subgraph Navegador["Navegador · origen http://localhost:5173"]
        Pages["pages/<br/>ExamListPage · ExamFormPage"] --> Hook["hooks/useExams"]
        Pages --> Api["services/examService.js<br/>listExams · createExam · deleteExam"]
        Hook --> Api
        Api --> Client["services/apiClient.js<br/>instancia Axios + interceptor Token"]
    end
    Client -- "GET/POST/DELETE /api/exams/<br/>Origin: http://localhost:5173<br/>Authorization: Token …" --> Cors
    subgraph Django["Django · http://127.0.0.1:8000"]
        Cors["CorsMiddleware<br/>CORS_ALLOWED_ORIGINS"] --> DRF["ExamViewSet (DRF)<br/>QuizPermission"]
        DRF --> Ser["ExamSerializer<br/>validate_title"]
        Ser --> DB[("SQLite")]
    end
    Cors -. "Access-Control-Allow-Origin: http://localhost:5173" .-> Client
```

- El **navegador** es quien aplica la política del mismo origen: React (`localhost:5173`) y Django (`127.0.0.1:8000`) son orígenes distintos, por eso la API debe responder con `Access-Control-Allow-Origin`.
- Toda dirección de la API vive en **un solo sitio** (`frontend/src/services/config.js`); ningún componente escribe URLs.
- Solo `frontend/src/services/` habla con la API (`apiClient.js` y los servicios `examService`, `productService`, `categoryService`). Componentes, páginas y hooks no pueden importar `axios` ni `apiClient`: ESLint lo impide con `no-restricted-imports`.
- `parseApiError` (`frontend/src/services/errors.js`) convierte cualquier fallo de Axios en un objeto `{ kind, title, message, status, fieldErrors }` que la interfaz sabe dibujar.

## 2. Qué origen espera cada lado

| Lado | Espera | Dónde se configura |
|---|---|---|
| **Backend (Django)** | Solo acepta peticiones de navegador desde los orígenes **exactos** `http://localhost:5173` y `http://127.0.0.1:5173`. No hay comodín (`CORS_ALLOW_ALL_ORIGINS = False`) y solo `/api/` se expone (`CORS_URLS_REGEX`). | `backend/.env` → `DJANGO_CORS_ALLOWED_ORIGINS` |
| **Frontend (React)** | Llama a la API en `http://127.0.0.1:8000/api` y se sirve **siempre** en el puerto `5173` (`strictPort: true`); si el puerto está ocupado Vite falla en lugar de saltar a 5174, que no estaría autorizado. | `frontend/.env.local` → `VITE_API_URL`, `VITE_API_TOKEN`; `frontend/vite.config.js` |

> Para otro entorno (p. ej. producción) basta con declarar su dominio en `DJANGO_CORS_ALLOWED_ORIGINS`, separado por comas. No se toca el código.

## 3. Cómo levantar los dos lados

Requisitos: Python 3.12+, Node.js 22.12+ (lo exigen Vitest 5 y jsdom 31), Git.

### 3.1 Backend — terminal 1

```powershell
cd backend
python -m venv .venv
.venv\Scripts\activate
pip install -r requirements.txt
copy .env.example .env
# Genera una clave y pégala en DJANGO_SECRET_KEY dentro de .env:
python -c "from django.core.management.utils import get_random_secret_key as k; print(k())"
python manage.py migrate
python manage.py seed_quiz        # crea datos de ejemplo e imprime QUIZ_TOKEN_HUMANO
python manage.py runserver 127.0.0.1:8000
```

Comprobación: abrir `http://127.0.0.1:8000/api/` y `http://127.0.0.1:8000/api/exams/` en el navegador.

### 3.2 Frontend — terminal 2

```powershell
cd frontend
npm install
copy .env.example .env.local
# Pega en VITE_API_TOKEN el valor de QUIZ_TOKEN_HUMANO que imprimió seed_quiz
npm run dev                       # http://localhost:5173
```

### 3.3 Variables de entorno

| Archivo | Variable | Ejemplo | Uso |
|---|---|---|---|
| `backend/.env` | `DJANGO_SECRET_KEY` | (aleatoria) | Clave de Django; ya no está escrita en `settings.py` |
| | `DJANGO_DEBUG` | `True` | Modo desarrollo |
| | `DJANGO_ALLOWED_HOSTS` | `127.0.0.1,localhost` | Hosts aceptados |
| | `DJANGO_CORS_ALLOWED_ORIGINS` | `http://localhost:5173,http://127.0.0.1:5173` | Orígenes autorizados por CORS |
| `frontend/.env.local` | `VITE_API_URL` | `http://127.0.0.1:8000/api` | Dirección base de la API |
| | `VITE_API_TOKEN` | `796e…` | Token DRF del usuario `profe` (crear y eliminar requieren autenticación) |

Ambos archivos están en `.gitignore`; en el repositorio solo se versionan las plantillas `.env.example`.

## 4. Servicios consumidos

| Operación | Función del cliente | Petición | Respuesta esperada |
|---|---|---|---|
| Listar | `listExams({ page, search })` | `GET /api/exams/?page=1&search=` | `200` `{ count, next, previous, results }` |
| Crear | `createExam({ title, description })` | `POST /api/exams/` | `201` examen creado · `400` errores por campo |
| Eliminar | `deleteExam(id)` | `DELETE /api/exams/{id}/` | `204 No Content` |

## 5. Tabla de la pantalla de listado (estados de la petición)

| Momento | Petición | Estado | Qué se muestra |
|---|---|---|---|
| Al entrar a `/exams` | `GET /api/exams/?page=1` dentro de `useEffect` | **Carga** (`isLoading && !data`) | Esqueleto animado de 5 filas con el texto “Cargando exámenes…” (`role="status"`, `aria-busy`) |
| Respuesta `200` | — | **Datos** | Tabla con ID, título, descripción, n.º de preguntas, fecha y botón Eliminar; paginación; si no hay filas, estado vacío con enlace a “Crear examen” |
| Sin respuesta / `4xx` / `5xx` | — | **Error** | Tarjeta roja con icono, título del problema, explicación, tipo (`network`, `auth`, `server`…) y código HTTP, y botón **Reintentar** que repite la petición |
| Tras eliminar o actualizar | `GET` de la página actual | Datos + refresco | La tabla se atenúa mientras llega la nueva respuesta (no se vuelve a mostrar el esqueleto) |

## 6. Errores provocados y observaciones

1. **CORS sin origen autorizado.** Con `DJANGO_CORS_ALLOWED_ORIGINS=http://localhost:3000` la API sigue respondiendo `200`, pero sin `Access-Control-Allow-Origin`; el navegador bloquea la respuesta y la consola muestra: *“…has been blocked by CORS policy: No 'Access-Control-Allow-Origin' header is present on the requested resource.”* Axios recibe un `ERR_NETWORK` sin `response`, y la interfaz muestra el estado de error. Al restaurar el origen, **Reintentar** recupera los datos.
2. **Validación desde el formulario.** Enviar el título vacío devuelve `400 {"title": ["El título es obligatorio."]}`; el mensaje se dibuja bajo el campo, que se marca con `aria-invalid`. Un título repetido devuelve “Ya existe un examen con ese título.”.
3. **Servidor apagado.** Con React abierto se detiene `runserver` y se pulsa **Actualizar**: aparece la tarjeta de error (no una pantalla en blanco). Al levantar Django, **Reintentar** vuelve a mostrar la tabla.
4. Desde JavaScript **no se puede distinguir** un bloqueo de CORS de un servidor caído (en ambos casos no hay `response`); por eso el mensaje menciona las dos causas y la consola del navegador es la que da el detalle.
5. El token en `VITE_API_TOKEN` es una simplificación de laboratorio: todo lo que se empaqueta con Vite es visible en el navegador. En producción se usaría un inicio de sesión que obtenga el token del usuario.
6. Como la autenticación va en la cabecera `Authorization` y no en cookies, `CORS_ALLOW_CREDENTIALS` queda en `False`.

Las capturas de todos los casos están en [`docs/evidencias/`](docs/evidencias).

## 7. Pruebas

```powershell
cd backend;  python manage.py test         # 20 pruebas (CORS, validación, permisos, cliente de consola, agente)
cd frontend; npm run lint                  # ESLint (configuración plana: react-hooks y react-refresh)
cd frontend; npm test                      # 28 pruebas (parseApiError, estados del listado, borrado, formulario, Pagination, DeleteButton, ErrorMessage)
```

Las mismas comprobaciones se ejecutan en GitHub Actions ([`.github/workflows/ci.yml`](.github/workflows/ci.yml)) en cada `push` y `pull_request` a `main`: el job **backend** (Python 3.12) corre `python manage.py test` y el job **frontend** (Node 22) corre `npm ci`, `npm run lint`, `npm test` y `npm run build`.

## 8. Normas aplicadas

- **Python / Django:** PEP 8, una aplicación por responsabilidad (`quiz`), modelos en singular, migraciones versionadas y `settings.py` sin credenciales escritas a mano.
- **React:** componentes en PascalCase, hooks con prefijo `use`, una carpeta por componente/página con su CSS y sus pruebas.
- Código, nombres y comentarios en inglés; documentación y entregables en español.

## 9. Historial de commits

Cada paso del procedimiento está en su propio commit (ver `git log --oneline`): importación del Lab 08 → variables de entorno → CORS → validación del serializador → proyecto React → módulo cliente Axios → listado con tres estados → borrado → formulario de alta → pruebas → corrección → documentación y evidencias.

## 10. Equipo y aportes

| Integrante | Aportes |
|---|---|
| **Alonso Abad Mejia** | Implementación del laboratorio: backend con CORS, cliente React, páginas, pruebas y evidencias. |
| **Farid Chávez Campos** | ESLint en el frontend (incluida la corrección del aviso `react-hooks/set-state-in-effect` en `useExams.js`), pruebas de `Pagination`, `DeleteButton` y `ErrorMessage`, e integración continua con GitHub Actions. |
