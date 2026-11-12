# Matriz de historias de usuario — Five Stick

Estado general: la implementación base está integrada en el código; falta validar cada criterio en un entorno PostgreSQL funcional antes de cerrar las historias. Cada fila corresponde a una historia de Jira y conserva sus subtareas asociadas.

## Ventas y cobranzas

| Jira | Historia | Alcance de aceptación | Evidencia / cierre |
|---|---|---|---|
| SCRUM-5 | HU-V01 Clientes | Registrar y consultar clientes con datos de contacto e identificación. | API protegida y formulario/listado; validar alta y lectura en PostgreSQL. |
| SCRUM-6 | HU-V02 Inventario | Buscar productos, consultar precio y existencias. | API de productos y consulta desde ventas; probar búsqueda y stock. |
| SCRUM-7 | HU-V03 Pedidos | Registrar pedidos de cliente y validar disponibilidad sin descontar stock antes de vender. | Transacción de pedido valida existencias; comprobar pedido con stock insuficiente. |
| SCRUM-8 | HU-V04 Venta del promotor | Registrar venta con artículos, precios, total, fecha y responsable. | Venta autenticada, cálculo desde precios del servidor y responsable asociado. |
| SCRUM-9 | HU-V05 Venta del encargado | Permitir venta por encargado y actualizar existencias. | Roles y transacción de salida de inventario. |
| SCRUM-10 | HU-V06 Nota de venta | Emitir nota asociada a cliente y venta, con productos, total y firma. | Nota enlazada a venta, campo de firma y número generado. |
| SCRUM-11 | HU-V07 Contado y crédito | Contado pagado automáticamente; crédito exige vencimiento y conserva saldo. | Método de pago, fecha límite y cálculo del saldo. |
| SCRUM-12 | HU-V08 Cobranzas | Registrar pagos parciales con fecha y recalcular saldo pendiente. | Pagos relacionados a venta con validación de sobrepago. |
| SCRUM-13 | HU-V09 Consulta de cobranzas | Administración consulta pagos, cliente, venta y saldo. | Endpoint administrativo de pagos; probar filtros y permisos. |
| SCRUM-14 | HU-V10 Historial de ventas | Filtrar ventas por fechas y responsable. | Filtros por rango de fechas; incluye filtro por período y responsable en la interfaz/API. |
| SCRUM-15 | HU-V11 Reporte de ventas | Resumir periodo, cantidad, total y detalle; exportar información. | Reporte API y exportación CSV en pantalla. |
| SCRUM-16 | HU-V12 Movimientos de stock | Descontar stock en ventas, impedir negativo y conservar movimientos/responsable. | Transacciones y libro de movimientos con entradas y salidas. |

## Compras

| Jira | Historia | Alcance de aceptación | Evidencia / cierre |
|---|---|---|---|
| SCRUM-17 | HU-C01 Proveedores | Registrar y consultar proveedores con contacto e identificación. | API de proveedores; validar formularios y duplicados si aplica. |
| SCRUM-18 | HU-C02 Pedido de compra | Crear pedido de compra para proveedor con productos y cantidades. | Pedido y líneas relacionados; validar persistencia. |
| SCRUM-19 | HU-C03 Recepción | Registrar recepción con diferencias respecto al pedido. | Recepción parcial/múltiple y diferencia por artículo. |
| SCRUM-20 | HU-C04 Verificación | Comparar solicitado/recibido y documentar faltantes, sobrantes y observaciones. | Diferencias y observaciones por línea. |
| SCRUM-21 | HU-C05 Documento de compra | Asociar nota/factura a la recepción. | Documento con número, fecha y total vinculado a recepción. |
| SCRUM-22 | HU-C06 Entrada de inventario | Aumentar stock por recepción y registrar responsable/movimiento. | Transacción de recepción y movimiento de entrada. |
| SCRUM-23 | HU-C07 Historial de compras | Consultar compras por proveedor y periodo. | Filtros API por proveedor y fechas. |
| SCRUM-24 | HU-C08 Reporte de inventario | Mostrar existencias y mínimos con opción de exportar. | Reporte ordenado y CSV en interfaz. |

## Pendientes de verificación conocidos

- Ejecutar los flujos completos contra una instancia PostgreSQL local controlada; solo se confirmó la aplicación de la migración en base temporal.
- Ejecutar pruebas funcionales de cada criterio (incluido el filtro de responsable de HU-V10) antes de cerrar las historias.
- Revisar criterios originales de cada historia y marcar individualmente las historias/subtareas en Jira después de las pruebas.
- Validar Docker/Render/Vercel en cuentas de despliegue; todavía no hay conexión externa configurada.

