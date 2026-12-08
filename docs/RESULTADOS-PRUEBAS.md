# Resultados de pruebas — Five Stick

Ejecución: 4 de diciembre de 2026, 14:53–14:56 · Commit `9490068`

## Entorno

| Elemento | Valor |
|---|---|
| Sistema operativo | Windows 11 Home (equipo de desarrollo) |
| Node.js | 24.16.0 |
| API | `apps/api/dist`, compilada en esta misma ejecución, puerto local 3917 |
| Base de datos | **Ninguna.** Docker Desktop no estaba en ejecución. La API arrancó con una `DATABASE_URL` que no apunta a ningún servidor |
| Script de seguridad y carga | [`scripts/pruebas-nfr.mjs`](../scripts/pruebas-nfr.mjs) (no crea ni modifica datos) |

**Alcance:** sin base de datos, esta ejecución solo valida lo que no depende de PostgreSQL: compilación, pruebas unitarias, autenticación, autorización por rol, cabeceras y rendimiento de la capa HTTP. Quedan **sin probar** los flujos con datos (ventas, pagos, stock, reportes) y el rendimiento de las consultas.

## 1. Compilación y pruebas automatizadas

| Prueba | Comando | Resultado |
|---|---|---|
| Tipos (API y web) | `npm run typecheck` | ✅ 0 errores |
| Build (API y web) | `npm run build` | ✅ OK en 3,3 s |
| Pruebas unitarias de la API | `npm test -w @ferreteria/api` | ✅ Vitest reporta 4/4, pero son **2 pruebas reales** contadas dos veces (ver nota) |
| Pruebas unitarias de la web | `npm test -w @ferreteria/web` | ✅ 2/2 (1 archivo) |
| Dependencias de producción | `npm audit --omit=dev` | ❌ 4 vulnerabilidades: 1 crítica y 3 altas |

**Nota:** Vitest también ejecuta la copia compilada `dist/customers/customers.service.spec.js`, así que cada prueba de la API se cuenta dos veces. Conviene excluir `dist/**` en la configuración de Vitest y que `tsconfig` no compile los `*.spec.ts`.

En total hay **4 pruebas reales**, y todas cubren solo el registro de clientes (`CustomersService` y el esquema `customerSchema`). `business.service.ts` (ventas, pagos, stock y compras) y `auth.ts` no tienen pruebas.

Las vulnerabilidades de `npm audit` son:

| Paquete | Severidad | Problema | Vía |
|---|---|---|---|
| cross-spawn | Crítica | Inyección de comandos y argumentos en Windows (versión >= 7.0.0 < 7.1.0) | Dependencia transitiva; `npm audit fix` la corrige |
| effect | Alta | ReDoS en `Schema.TemplateLiteral` | prisma → @prisma/config → effect |
| @prisma/config, prisma | Alta | Dependen de la versión vulnerable de effect | El CLI de Prisma, que se usa en `migrate deploy` |

## 2. Rendimiento (capa HTTP, sin base de datos)

2.000 solicitudes con 20 conexiones simultáneas, después de 50 solicitudes de calentamiento:

| Endpoint | Resultado HTTP | p50 | p95 | Máx. | Throughput |
|---|---|---:|---:|---:|---:|
| `GET /api/health` | 200 × 2.000 | 2,1 ms | 6,4 ms | 16,4 ms | 6.891 req/s |
| `GET /api/customers` sin token (lo rechaza el guard) | 401 × 2.000 | 1,6 ms | 4,6 ms | 7,2 ms | 9.520 req/s |

| Otras mediciones | Resultado |
|---|---|
| Verificación de contraseña (scrypt, 20 muestras) | p50 22,8 ms; p95 40,7 ms por login. Es un costo aceptable que además frena la fuerza bruta |
| JavaScript de la web | 463 KB (141 KB gzip); CSS de 11 KB (3,1 KB gzip). Cumple RNF-04 (≤ 200 KB gzip) |
| Precache de la PWA | 6 entradas, 464 KiB |

**Conclusión:** la capa HTTP no será el cuello de botella. RNF-01 a RNF-03 dependen de las consultas a PostgreSQL, que todavía no se midieron. Riesgo identificado: `listProducts`, `listSales`, `listPayments` y `listMovements` devuelven **todas** las filas sin paginar, así que el tiempo de respuesta crece con el historial.

## 3. Seguridad

| # | Caso | Esperado | Obtenido | Resultado |
|---|---|---|---|---|
| S1 | Endpoint de negocio sin token | 401 | 401 | ✅ |
| S2 | Token firmado con otra clave | 401 | 401 | ✅ |
| S3 | Token con `alg: none` | 401 | 401 | ✅ |
| S4 | Token de acceso vencido | 401 | 401 | ✅ |
| S5 | Refresh token usado como token de acceso | 401 | 401 | ✅ |
| S6 | Promotor → `GET /reports/sales` | 403 | 403 | ✅ |
| S7 | Promotor → `GET /auth/users` | 403 | 403 | ✅ |
| S8 | Promotor → `POST /products` | 403 | 403 | ✅ |
| S9 | Promotor → `PUT /products/:id/stock` | 403 | 403 | ✅ |
| S10 | Promotor → `GET /purchase-orders` | 403 | 403 | ✅ |
| S11 | Promotor → `GET /payments` (HU-V09 es del Administrador) | 403 | 500 | ❌ El guard deja pasar al Promotor; el 500 aparece después, al no haber base. Lo confirma `business.controller.ts:27`, que no declara `@Roles("ADMIN")`. Lo mismo pasa con `GET /sales` (HU-V10) |
| S12 | Cabeceras de seguridad | nosniff, DENY, Referrer-Policy, HSTS, sin X-Powered-By | Las 3 primeras OK; **sin HSTS**; `X-Powered-By: Express` | ⚠️ |
| S13 | CORS desde un origen ajeno | Sin `Access-Control-Allow-Origin` | Sin cabecera | ✅ |
| S14 | `GET /api/docs` (Swagger) | Protegido en producción | 200, público | ⚠️ |
| S15 | Login con un cuerpo de 200 KB | Rechazado | 413 | ✅ |
| S16 | 30 logins fallidos seguidos | 429 o bloqueo tras 5 intentos | 30 × 500 (falta la base) y ningún 429 | ❌ No hay límite de intentos (la API no tiene throttler) |

Hallazgos de la revisión de código (no son ejecuciones):

| Severidad | Hallazgo | Ubicación |
|---|---|---|
| Alta | Cualquier rol consulta todas las cobranzas y el historial de ventas | `business.controller.ts:23,27` |
| Alta | Sin protección contra fuerza bruta en `/auth/login` | `auth.controller.ts` |
| Media | Una nota de venta firmada se puede sobrescribir o "desfirmar" con otro `POST /sales/:id/note` | `business.service.ts`, `createSalesNote` (`upsert`) |
| Media | Los pagos no guardan quién los registró | modelo `Payment`, `createPayment` |
| Media | `/health` responde "ok" aunque la base esté caída | `health.controller.ts` |
| Baja | Saldo y pagos calculados con `Number` (coma flotante) en vez de `Decimal` | `listSales`, `createPayment`, `listPayments` |
| Baja | `POST /purchase-orders` con un proveedor inexistente devuelve 500 en vez de 404 | `createPurchaseOrder` |
| Baja | Las sesiones vencidas nunca se borran de la tabla `Session` | `auth.ts` |

## 4. Pruebas no ejecutadas

| Prueba | Requisito | Qué falta |
|---|---|---|
| Flujos funcionales de las 20 historias (login real, venta, pago, recepción) | Criterios de aceptación | Una base PostgreSQL activa (`docker compose up -d postgres`) |
| Carga con datos (volumen de referencia) | RNF-01, 02, 03 | Base poblada y un script de carga con datos |
| 50 ventas simultáneas de la última unidad | RNF-16 | Base activa |
| Restauración de un respaldo | RNF-19 | Que exista el primer respaldo ([`PLAN-RESPALDOS.md`](PLAN-RESPALDOS.md)) |
| Lighthouse móvil y PWA en dispositivos | RNF-04, 20 | Web desplegada o servida en local |
| Cabeceras y HTTPS en producción | RNF-11, 12 | Despliegue en Render y Vercel |

## 5. Flujos funcionales con PostgreSQL (8 de diciembre de 2026)

Ejecución sobre el commit `4ca1cab`, con un contenedor `postgres:17-alpine` temporal (puerto local 55432), migraciones aplicadas con `prisma migrate deploy`, el administrador de `seed.ts` y los datos de `seed-demo.ts`. La API se compiló y se ejecutó en el puerto 3100.

| Verificación | Resultado |
|---|---|
| `npm run typecheck`, `npm test -w @ferreteria/api` | ✅ 0 errores · 19/19 pruebas |
| `npm audit --omit=dev` | ✅ 0 vulnerabilidades (RNF-13 resuelto) |
| `scripts/prueba-flujos.mjs` (permisos, venta a crédito, cobranza, nota, compras, reportes, seguridad) | ✅ 25 correctas, 0 fallidas |
| HU-V05: venta registrada por el Encargado, con él como responsable y stock descontado | ✅ 201 |
| HU-V09: `GET /payments?customerId` devuelve solo pagos del cliente | ✅ |
| HU-C03/C04: el Encargado lista pedidos de compra para vincular la recepción (corregido en `4ca1cab`; antes 403) | ✅ 200 |
| HU-C06: la recepción suma stock solo al producto recibido y registra la entrada con responsable y fecha | ✅ 9 → 13; no recibido 12 → 12 |
| HU-C07: `GET /purchase-orders?supplierId&from&to` filtra por proveedor y fecha | ✅ |
| Swagger en `/api/docs` en desarrollo | ✅ 200 |
| `seed-demo.ts` ejecutado por segunda vez | ✅ "Los datos de demostración ya existen. No se hizo ningún cambio." |
| `seed-demo.ts` con `NODE_ENV=production` | ✅ Se niega a ejecutarse |

Siguen pendientes: paginación de listados (RNF-01, SCRUM-121), primer respaldo y prueba de restauración (RNF-19, SCRUM-126) y las pruebas en producción, porque el sistema aún no está desplegado (SCRUM-3).

## Cómo repetir estas pruebas

```bash
npm run typecheck && npm run build && npm test
npm audit --omit=dev
# Con la API corriendo (npm run dev o node apps/api/dist/main.js):
API_URL=http://127.0.0.1:3000/api JWT_SECRET=<el mismo de la API> node scripts/pruebas-nfr.mjs
```
