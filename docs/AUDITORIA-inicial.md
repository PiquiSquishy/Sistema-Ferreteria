# Auditoría inicial — Sistema de ventas y cobranzas

Fecha: 12 de noviembre de 2026

## Fuentes revisadas

- Carpeta local del proyecto: hojas de usuario, modelo EA y diagramas compartidos de ventas y compras.
- Tablero Jira SCRUM (mostrado como espacio Tigres).
- Repositorio privado PiquiSquishy/Sistema-Ferreteria.

## Estado del código

La carpeta local no contenía código, carpeta Git, dependencias, pruebas o historial que auditar. El repositorio de GitHub se creó durante esta sesión; inicialmente contiene solo README.md. Por tanto, no hay una aplicación existente que pueda ejecutarse ni funcionalidades cuya implementación se pueda verificar.

## Requisitos observados

El Excel tiene 20 historias con criterios: 12 de ventas/cobranzas e inventario y 8 de compras/abastecimiento.

Ventas incluye clientes, consulta de stock, pedidos, ventas, notas de venta, contado/crédito, pagos de cobranza, consulta de deudas, historial, reportes y movimientos de salida. Los diagramas incluyen los actores Cliente, Promotor, Encargado y Administrador y los procesos Pedido, Venta, Nota de venta, Cobranzas, Inventario y Libro de ventas.

Compras incluye proveedores, pedidos de compra, recepción, verificación, documentos de compra, ingreso al inventario, consulta de compras e informe de inventario. El diagrama muestra al Administrador creando el pedido, al Proveedor entregando mercadería y nota de compra, y al Encargado registrando el inventario.

## Jira y trazabilidad

El acceso a Jira funciona. En el tablero visible solo aparecen SCRUM-1 (Task 1, Por hacer) y SCRUM-2 (Task 2, En curso), ambos en Sprint 0 y sin descripción, criterios de aceptación, prioridad ni responsable asignado. No se observa vínculo con las historias HU-V01–HU-V12 ni HU-C01–HU-C08. No se puede inferir el alcance o avance del sistema desde esas tareas. No asocié este trabajo a una tarea genérica ni inventé requisitos.

## Stack y arquitectura

No se encontró stack implementado localmente. El stack objetivo del encargo es React, TypeScript y Vite; NestJS, TypeScript, Prisma y PostgreSQL; JWT/refresh tokens; OpenAPI; y PWA. No hay configuración comprobada para Supabase, Vercel, Render, Docker ni servicios de despliegue.

## Diferencias y preguntas funcionales

- No es posible verificar historias terminadas, bugs ni avances de desarrollo porque no hay código.
- Jira no representa el backlog especificado en el Excel.
- HU-V03 (pedido) y HU-V04/HU-V05 (venta) no aclaran si una venta debe nacer de un pedido o puede registrarse directamente; el diagrama muestra ambos caminos.
- Faltan reglas para pagos parciales, cálculo del saldo, vencimientos, anulaciones/devoluciones, ajustes de inventario, precios históricos y ventas concurrentes de las últimas unidades.
- No se detallan unicidad de identificadores ni permisos exactos por rol.
- La lectura del modelo EAP completo no estuvo disponible; para su contenido se tomaron como evidencia los dos diagramas compartidos y el Excel.

Estas dudas afectan saldos, stock y documentos comerciales y requieren definición antes de fijar esos comportamientos.

## Riesgos y deuda técnica

Sin código no es posible evaluar duplicación, rendimiento ni vulnerabilidades de implementación. El diseño debe proteger consistencia transaccional entre ventas, pagos, deuda y stock; registrar movimientos de inventario; y verificar permisos en el servidor. La operación requiere conexión al backend y confirmación del servidor; no se planificará operación offline para ventas, pagos o cobranzas.

## Plan de continuidad

1. Acordar el proyecto/backlog correcto de Jira y vincular entregas a historias reales.
2. Resolver las reglas abiertas de pedidos, crédito, pagos y movimientos de stock antes de implementar esas operaciones.
3. Crear una base modular para usuarios, clientes/proveedores, catálogo/inventario, compras, ventas, pagos/cobranzas y reportes.
4. Añadir pruebas con cada flujo confirmado y revisar el comportamiento integral antes de marcar historias terminadas.
5. Configurar despliegue y credenciales solo al disponer de entornos confirmados; no hacer migraciones destructivas ni publicar a producción sin autorización.
