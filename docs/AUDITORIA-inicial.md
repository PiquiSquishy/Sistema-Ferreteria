# Auditoría inicial — Sistema de ventas y cobranzas

Fecha: 12 de noviembre de 2026

## Fuentes revisadas

- Carpeta local del proyecto, historias del Excel y archivo Enterprise Architect.
- Diagramas compartidos para ventas/cobranzas y compras.
- Backlog y tablero del proyecto Jira Tigres / SCRUM.
- Repositorio privado PiquiSquishy/Sistema-Ferreteria.

## Estado del código

La carpeta local no contenía código, carpeta Git, dependencias, pruebas ni historial que auditar. El repositorio de GitHub se creó durante esta sesión; contiene el README inicial y este informe. Aún no hay aplicación que ejecutar ni funcionalidades cuya implementación se pueda verificar.

## Requisitos y procesos observados

El Excel contiene 20 historias con criterios: HU-V01–HU-V12 (ventas/cobranzas e inventario) y HU-C01–HU-C08 (compras/abastecimiento).

Ventas incluye clientes, consulta de stock, pedidos, ventas, notas de venta, contado/crédito, cobranzas, consulta de deudas, historial, reportes y movimientos de salida. Los diagramas muestran los actores Cliente, Promotor, Encargado y Administrador y los procesos Pedido, Venta, Nota de venta, Cobranzas, Inventario y Libro de ventas.

Compras incluye proveedores, pedidos, recepción y verificación de mercadería, documentos de compra, ingreso al inventario, consulta de compras e informe de inventario. El diagrama muestra al Administrador registrando el pedido, al Proveedor entregando mercadería y nota de compra, y al Encargado registrando el ingreso.

## Jira y trazabilidad

Se confirmó que Tigres / SCRUM es el proyecto correcto. El backlog sí contiene las 20 historias del Excel, en las claves SCRUM-5 a SCRUM-24. Las descripciones observadas incluyen los criterios de aceptación; por ejemplo, SCRUM-5/HU-V01, SCRUM-12/HU-V08 y SCRUM-24/HU-C08 coinciden con las historias de origen. Las historias tienen prioridades y estimaciones; además, muestran subtareas asignadas a integrantes del equipo. No cambiaré responsables, puntos, prioridades ni fechas arbitrariamente.

SCRUM Sprint 0 (8–22 nov) contiene SCRUM-1 (“Task 1”, Por hacer) y SCRUM-2 (“Task 2”, En curso), sin descripción ni criterios. Sprint 1 contiene SCRUM-5/HU-V01, SCRUM-6/HU-V02 y SCRUM-7/HU-V03, todos Por hacer. El backlog general contiene SCRUM-3 (“Task 3”, En curso) y las otras 17 historias. Hay tres tareas genéricas sin relación visible con el sistema. No asocié auditoría o desarrollo a esas tareas ni inventé alcance para ellas.

Las historias y subtareas existentes hacen innecesario duplicar el backlog. El trabajo debe actualizarse en su historia y subtarea correspondiente cuando exista código y evidencia real.

## Stack y arquitectura

No se encontró stack implementado localmente. El stack objetivo aprobado es React, TypeScript y Vite; NestJS, TypeScript, Prisma y PostgreSQL; JWT/refresh tokens; OpenAPI; y PWA. No hay configuración comprobada para Supabase, Vercel, Render, Docker ni servicios de despliegue.

## Diferencias y preguntas funcionales

- No se pueden confirmar historias terminadas, bugs ni avances de desarrollo porque no hay código local o conectado al repositorio.
- El backlog de Jira corresponde al Excel; los tres ítems genéricos SCRUM-1, SCRUM-2 y SCRUM-3 no tienen contexto suficiente.
- HU-V03 (pedido) y HU-V04/HU-V05 (venta) no definen si una venta debe originarse en un pedido o puede registrarse directamente; el diagrama muestra ambos caminos.
- Faltan reglas para pagos parciales, cálculo de saldo, vencimientos, anulaciones/devoluciones, ajustes de inventario, precios históricos y ventas concurrentes de las últimas unidades.
- No se detallan unicidad de identificadores ni permisos exactos por rol.
- El archivo EAP está disponible, pero el contenido completo de sus diagramas no se pudo extraer en esta revisión; para los procesos se usaron las imágenes compartidas y el Excel.

Estas dudas afectan saldos, stock y documentos comerciales; documentaré cualquier definición necesaria antes de implementar esos comportamientos.

## Riesgos y deuda técnica

Sin código no es posible evaluar duplicación, rendimiento ni vulnerabilidades de implementación. La aplicación debe mantener consistencia transaccional entre ventas, pagos, deuda y stock; registrar movimientos de inventario; y verificar permisos en el servidor. Ventas, pagos y cobranzas requieren conexión y confirmación del backend; no se implementará operación offline para esas operaciones.

## Plan de continuidad

1. Usar las historias y subtareas ya existentes en Jira; actualizar estado y comentarios solo con trabajo comprobable.
2. Resolver las reglas abiertas de pedidos, crédito, pagos y movimientos de stock antes de implementar dichas operaciones.
3. Preparar módulos para usuarios, clientes/proveedores, catálogo/inventario, compras, ventas, pagos/cobranzas y reportes.
4. Añadir pruebas con cada flujo y registrar resultados reales en la historia correspondiente.
5. Preparar despliegue y credenciales cuando los entornos estén confirmados; no ejecutar migraciones destructivas ni publicar a producción sin autorización.
