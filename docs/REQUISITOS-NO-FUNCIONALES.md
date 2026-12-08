# Matriz de requisitos no funcionales — Five Stick

Versión 0.1 (propuesta para validar) · 4 de diciembre de 2026

## Estado del acuerdo

**Esta matriz todavía no está acordada con los usuarios.** Ni el Excel de historias ni Jira ni los documentos del repositorio registran requisitos no funcionales. Las metas de abajo son una **propuesta** basada en:

- el tamaño del negocio (una tienda, 4 roles: Cliente, Promotor, Encargado y Administrador);
- las historias HU-V01–HU-V12 y HU-C01–HU-C08;
- lo que el código ya implementa.

Para que la matriz quede acordada, revísenla con el dueño o el Administrador de Five Stick, ajusten las metas y completen la tabla de firmas del final. La columna **Estado** resume lo comprobado el 4/12/2026; el detalle está en [`RESULTADOS-PRUEBAS.md`](RESULTADOS-PRUEBAS.md).

Convenciones:
- **Prioridad:** M = obligatorio, D = deseable.
- **p95:** el 95 % de las operaciones termina dentro de ese tiempo.
- **Volumen de referencia:** 1.000 productos, 2.000 clientes, 10.000 ventas y 10 usuarios simultáneos.

## Rendimiento

| ID | Requisito | Meta medible | Verificación | Prior. | Estado |
|---|---|---|---|---|---|
| RNF-01 | Respuesta de consultas (productos, clientes, pedidos, historial) | p95 ≤ 1 s con el volumen de referencia | Prueba de carga con base PostgreSQL poblada | M | ⏳ No medido: no hay base disponible. Riesgo: los listados no tienen paginación |
| RNF-02 | Registrar venta, pago o recepción | p95 ≤ 2 s, 10 usuarios simultáneos | Prueba de carga sobre `POST /sales` y `/payments` | M | ⏳ No medido |
| RNF-03 | Reporte mensual de ventas e inventario | ≤ 5 s para un mes con 1.000 ventas | Cronometrar `GET /reports/*` | D | ⏳ No medido |
| RNF-04 | Carga inicial de la web | JS ≤ 200 KB comprimido; interfaz usable en ≤ 3 s en 4G | Tamaño del build y Lighthouse móvil | M | ✅ JS de 141 KB gzip. Lighthouse pendiente |
| RNF-05 | Capacidad del servidor de aplicación | ≥ 100 req/s sin errores con 20 conexiones simultáneas | Carga sobre endpoints sin base de datos | D | ✅ 6.891 req/s, p95 de 6,4 ms (`/health`) |

## Seguridad

| ID | Requisito | Meta medible | Verificación | Prior. | Estado |
|---|---|---|---|---|---|
| RNF-06 | Autenticación obligatoria | 100 % de los endpoints de negocio responden 401 sin token válido, con firma falsa, con `alg:none`, vencido o de tipo refresh | Pruebas S1–S5 | M | ✅ Cumple |
| RNF-07 | Autorización por rol (ver README › Roles) | 0 accesos fuera del rol; cada endpoint con su rol declarado | Pruebas S6–S11 | M | ❌ **Falla:** `GET /payments` y `GET /sales` están abiertos a todos los roles, pero HU-V09 y HU-V10 son del Administrador. Hay que acordar si el Promotor y el Encargado pueden ver el historial |
| RNF-08 | Almacenamiento de contraseñas | Mínimo 12 caracteres; hash scrypt con sal única; nunca en texto plano ni en logs | Revisión de código (`auth.ts`) | M | ✅ Cumple |
| RNF-09 | Duración de la sesión | Token de acceso de 15 min; refresh rotatorio de ≤ 30 días; el cierre de sesión revoca el refresh | Revisión de código y prueba de login | M | ✅ Implementado. A acordar: con 30 días, un equipo compartido queda con la sesión abierta |
| RNF-10 | Protección contra fuerza bruta | Bloqueo o 429 tras 5 intentos fallidos en 15 min por usuario o IP | Prueba S16 | M | ❌ No hay límite de intentos |
| RNF-11 | Cifrado en tránsito | 100 % del tráfico por HTTPS; HSTS ≥ 6 meses | Revisar cabeceras en producción | M | ⚠️ El HTTPS lo darían Render y Vercel (todavía sin desplegar). La API no envía HSTS |
| RNF-12 | Superficie expuesta | Swagger deshabilitado o protegido en producción; sin `X-Powered-By`; CORS solo para `WEB_ORIGIN` | Prueba S12–S14 | D | ⚠️ El CORS cumple. Swagger es público y la API expone `X-Powered-By: Express` |
| RNF-13 | Dependencias | 0 vulnerabilidades altas o críticas en `npm audit` | `npm audit` en cada entrega | M | ❌ 1 crítica (cross-spawn) y 3 altas (cadena prisma → @prisma/config → effect) |
| RNF-14 | Trazabilidad de operaciones | 100 % de los movimientos de stock, ventas, pagos y notas registran responsable y fecha; las notas firmadas no se pueden modificar | Revisión del esquema y la API | M | ⚠️ El stock y las ventas cumplen. Los pagos no guardan responsable y una nota firmada se puede sobrescribir (`upsert`) |
| RNF-15 | Secretos | Ningún secreto en Git; la API no arranca con un `JWT_SECRET` débil o de ejemplo | Revisión de `.gitignore` y del arranque | M | ✅ Cumple |

## Integridad y fiabilidad

| ID | Requisito | Meta medible | Verificación | Prior. | Estado |
|---|---|---|---|---|---|
| RNF-16 | El stock nunca queda negativo | 0 ventas con stock < 0 en 50 ventas simultáneas de la última unidad | Prueba de concurrencia con base real | M | ⏳ Diseño correcto (decremento condicionado + transacción `Serializable`), pero no probado con base real |
| RNF-17 | Consistencia de venta, pago y saldo | La suma de pagos nunca supera el total; el saldo se calcula con 2 decimales exactos | Pruebas unitarias del servicio | M | ⚠️ Rechaza el sobrepago, pero suma los pagos con `Number` (coma flotante) en vez de `Decimal` |
| RNF-18 | Disponibilidad | ≥ 99 % mensual en horario de atención; el health check verifica la base | Monitor externo contra `/api/health` | D | ⚠️ `/health` no consulta la base: responde "ok" aunque PostgreSQL esté caído |
| RNF-19 | Recuperación ante pérdida de datos | RPO ≤ 24 h; RTO ≤ 4 h; prueba de restauración mensual | [`PLAN-RESPALDOS.md`](PLAN-RESPALDOS.md) | M | ❌ No existen respaldos configurados. El plan está propuesto |

## Usabilidad, compatibilidad y mantenibilidad

| ID | Requisito | Meta medible | Verificación | Prior. | Estado |
|---|---|---|---|---|---|
| RNF-20 | Plataformas | Funciona en las 2 últimas versiones de Chrome y Edge (escritorio y Android); instalable como PWA | Prueba manual en dispositivos | M | ⏳ Manifest y service worker generados; falta la prueba en dispositivos |
| RNF-21 | Operación sin conexión | 0 ventas o pagos guardados sin confirmación del servidor; mensaje claro cuando no hay conexión | Prueba con la red desactivada | M | ✅ Por diseño (`api.ts`). Falta la prueba manual |
| RNF-22 | Idioma y mensajes | 100 % de la interfaz y de los errores en español, sin trazas técnicas | Revisión de pantallas | M | ✅ Cumple en el código revisado |
| RNF-23 | Calidad del código | typecheck y build sin errores; cobertura ≥ 60 % en `business.service.ts` y `auth.ts` | CI con `npm run typecheck`, `build` y `test` | M | ⚠️ typecheck y build OK. Solo hay 4 pruebas reales, todas de clientes; la lógica de ventas, pagos y stock tiene 0 pruebas |
| RNF-24 | Portabilidad del despliegue | Levantar un entorno nuevo en ≤ 30 min siguiendo el README | Ensayo en un equipo limpio | D | ⏳ Docker, Render y Vercel preparados; sin ensayo |

## Resumen

| Estado | Cantidad | IDs |
|---|---:|---|
| ✅ Cumple | 8 | RNF-04, 05, 06, 08, 09, 15, 21, 22 |
| ⚠️ Parcial | 7 | RNF-11, 12, 14, 16, 17, 18, 23 |
| ❌ No cumple | 4 | RNF-07, 10, 13, 19 |
| ⏳ Sin medir | 5 | RNF-01, 02, 03, 20, 24 |

RNF-16 cuenta como parcial: el diseño es correcto, pero falta la prueba con base real.

## Preguntas para cerrar con los usuarios

1. ¿Cuántas personas usan el sistema a la vez en el día de más venta? Ese número ajusta la meta de 10 usuarios simultáneos de RNF-01 y RNF-02.
2. ¿Cuántas horas de ventas pueden perder como máximo si se cae el servidor (RPO), y cuánto tiempo pueden esperar sin sistema (RTO)?
3. ¿El Promotor y el Encargado pueden ver el historial de ventas y las cobranzas de todos, solo lo suyo, o nada? (RNF-07)
4. ¿Las computadoras de la tienda son compartidas? Si lo son, conviene acortar la sesión de 30 días (RNF-09).
5. ¿Qué horario de atención debe cubrir la disponibilidad del 99 %? (RNF-18)

## Aprobación

| Rol | Nombre | Fecha | Firma / conformidad |
|---|---|---|---|
| Dueño / Administrador Five Stick | | | |
| Representante de Promotores | | | |
| Representante de Encargados | | | |
| Equipo de desarrollo (Scrum Master) | | | |
