# Sistema Ferretería

Aplicación web progresiva para ventas, compras, inventario y cobranzas de Five Stick. Este repositorio contiene el frontend React/TypeScript, la API NestJS, el esquema PostgreSQL y la primera migración integral.

## Módulos implementados

- Clientes y proveedores con validación de datos y NIT opcional.
- Catálogo de productos, consulta/búsqueda de existencias, mínimos de stock, ajustes y libro de movimientos.
- Pedidos de clientes y conversión de pedido a venta.
- Ventas de contado y crédito, nota de venta con firma, descuento de stock transaccional y responsable.
- Cobranzas con pagos parciales, vencimiento y saldo pendiente.
- Pedidos de compra, recepciones parciales, comparación de cantidades, observaciones, documento asociado e ingreso a inventario.
- Historial, filtros y reportes CSV de ventas e inventario.
- Inicio de sesión JWT con refresh token rotatorio, administración de usuarios y permisos por rol en la API.
- Manifest y service worker PWA. Las operaciones comerciales siempre requieren respuesta del servidor; no se guardan ventas ni pagos sin conexión.

## Ejecutar en desarrollo

Requisitos: Node.js 24+, npm y Docker Desktop para PostgreSQL local (o una instancia PostgreSQL compatible).

1. Instala las dependencias desde la raíz con `npm install`.
2. Inicia la base local con `docker compose up -d postgres`.
3. Copia `apps/api/.env.example` a `apps/api/.env`. Para la base local conserva `DATABASE_URL` del ejemplo y cambia `JWT_SECRET` por una cadena aleatoria propia de al menos 32 caracteres.
4. Genera el cliente y aplica el esquema: `npm run db:generate -w @ferreteria/api` y `npm run db:migrate -w @ferreteria/api`.
5. Define `ADMIN_PASSWORD` en el archivo local `.env` con una contraseña propia de al menos 12 caracteres; luego ejecuta `npm run db:seed -w @ferreteria/api` para crear o actualizar el usuario administrador inicial.
6. Copia `apps/web/.env.example` a `apps/web/.env` si necesitas cambiar `VITE_API_URL`.
7. Inicia la API y la web con `npm run dev`.

La interfaz queda en `http://localhost:5173`, la API en `http://localhost:3000/api` y Swagger en `http://localhost:3000/api/docs`.

Para Supabase, configura `DATABASE_URL` con la conexión de runtime y `DIRECT_URL` con la conexión directa que Prisma usa para migraciones. Nunca guardes valores reales en Git.

## Roles

- **Promotor:** clientes, inventario, pedidos, ventas y registro de pagos.
- **Encargado:** las operaciones de tienda, proveedores, compras, recepciones y ajustes de stock.
- **Administrador:** acceso completo, usuarios y reportes.

La interfaz oculta módulos no disponibles para el rol y la API vuelve a verificar cada permiso. La cuenta inicial se crea únicamente mediante el seed y credenciales configuradas por la persona que instala el sistema.

## Comprobaciones

- `npm run typecheck`
- `npm run build`
- `npm test`

Las migraciones de PostgreSQL se aplicaron correctamente en una instancia temporal aislada. La prueba integral de login y operaciones requiere una base PostgreSQL activa y queda pendiente; no se modificó ninguna base instalada ni se conservaron datos de prueba.

## Despliegue

Hay archivos de preparación para Docker, Render y Vercel. La API requiere `DATABASE_URL`, `JWT_SECRET` y `WEB_ORIGIN`; el frontend requiere `VITE_API_URL`. En producción configura una conexión segura a Supabase, configura una clave JWT propia y aplica las migraciones de forma controlada antes de iniciar tráfico. No se desplegó en servicios externos: faltan las credenciales del proyecto Supabase, Render y Vercel.

## Trazabilidad

La matriz de historias y el estado inicial de Jira/GitHub están en [`docs/AUDITORIA-inicial.md`](docs/AUDITORIA-inicial.md). El backlog contiene las historias HU-V01–HU-V12 y HU-C01–HU-C08, más sus subtareas. Los tickets genéricos SCRUM-1, SCRUM-2 y SCRUM-3 no traían descripción ni criterios; sus alcances ahora están documentados en Jira. SCRUM-1 quedó finalizado; SCRUM-2 y SCRUM-3 permanecen en curso mientras se completan pruebas funcionales y configuración externa. La matriz de historias está en `docs/MATRIZ-HISTORIAS.md`.

