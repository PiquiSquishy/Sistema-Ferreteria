# Sistema Ferretería

Sistema web para ventas, compras, inventario y cobranzas, basado en las historias HU-V01–HU-V12 y HU-C01–HU-C08.

## Estado

En desarrollo. La primera rama de trabajo prepara el monorepo e implementa el flujo inicial de registro y consulta de clientes (SCRUM-5 / HU-V01). No desplegar ni conectar a datos reales todavía: no hay autenticación, configuración de producción ni base PostgreSQL validada.

## Stack

- `apps/web`: React, TypeScript, Vite, React Router, TanStack Query, React Hook Form, Zod y PWA.
- `apps/api`: NestJS, TypeScript, Prisma y PostgreSQL.
- `docs/AUDITORIA-inicial.md`: inventario del estado real y trazabilidad con Jira.

## Requisitos locales

- Node.js 24 o superior.
- PostgreSQL local para persistencia.

## Preparar y ejecutar

1. Instala dependencias desde la raíz: `npm install`.
2. Copia `apps/api/.env.example` a `apps/api/.env` y configura `DATABASE_URL` con una base de desarrollo local.
3. Copia `apps/web/.env.example` a `apps/web/.env` si la API no escucha en `http://localhost:3000/api`.
4. Genera el cliente y aplica la migración inicial en una base de desarrollo vacía: `npm exec -w @ferreteria/api prisma generate` y `npm exec -w @ferreteria/api prisma migrate deploy`.
5. Inicia API y web: `npm run dev`.

La web queda en `http://localhost:5173`; la API en `http://localhost:3000/api`; Swagger en `http://localhost:3000/api/docs`.

## Validación

`npm run typecheck`, `npm test` y `npm run build` ejecutan las verificaciones configuradas. Las pruebas actuales cubren la validación de los campos del cliente y las llamadas del servicio de persistencia; no sustituyen pruebas de integración contra PostgreSQL.

## Límites actuales

- Todavía falta autenticación y autorización por rol; la API actual es solo de desarrollo y no debe exponerse a una red pública.
- Sin `DATABASE_URL` no es posible verificar una operación real de lectura/escritura ni aplicar migraciones.
- No hay modo offline para operaciones comerciales.
- Ventas a crédito, pagos parciales, anulaciones y otros asuntos abiertos están documentados en la auditoría; no se les asignaron reglas inventadas.
