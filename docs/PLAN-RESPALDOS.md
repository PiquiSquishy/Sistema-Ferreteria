# Plan de respaldos y recuperación — Five Stick

Versión 0.1 (propuesta) · 4 de diciembre de 2026 · Cubre el requisito RNF-19

## Situación actual

**Hoy no existe ningún respaldo.** La única información con estado es la base PostgreSQL:
- en desarrollo, el volumen Docker `ferreteria_postgres` de `compose.yaml`;
- en producción, Supabase (planificado, todavía no configurado).

El frontend y la API se pueden reconstruir desde Git, así que no hace falta respaldarlos.

Además, `render.yaml` ejecuta `prisma migrate deploy` en cada despliegue **sin un respaldo previo**.

## Qué se respalda

| Elemento | Dónde vive | Cómo se respalda | Por qué |
|---|---|---|---|
| Base de datos (ventas, pagos, stock, movimientos, usuarios, sesiones) | PostgreSQL | `pg_dump` diario más el respaldo del proveedor | Es la información del negocio; no se puede reconstruir |
| Secretos (`JWT_SECRET`, `DATABASE_URL`, `ADMIN_PASSWORD`) | Render, Supabase y `.env` locales | Gestor de contraseñas del Administrador, **nunca** junto al dump | Hacen falta para volver a levantar el sistema |
| Código, migraciones y documentos | GitHub `PiquiSquishy/Sistema-Ferreteria` | Ya replicado por Git | Se reconstruye con `git clone` |
| Excel de historias y modelo EA (`.eap`) | Carpeta del proyecto (fuera de Git) | Carpeta del equipo en OneDrive | Hoy están en `.gitignore` y solo en esta PC |

## Objetivos

| Métrica | Meta | Significado |
|---|---|---|
| **RPO** (pérdida máxima de datos) | ≤ 24 h | En el peor caso se pierden las operaciones del día. Tienen el respaldo en papel de las notas de venta firmadas |
| **RTO** (tiempo máximo sin sistema) | ≤ 4 h | Se restaura durante la misma jornada |
| Prueba de restauración | 1 por mes, exitosa | Un respaldo que nunca se restauró no cuenta como respaldo |

Si los usuarios piden un RPO menor (por ejemplo, 1 h), hay que activar la recuperación a un punto en el tiempo (PITR) de Supabase, que requiere un plan pago.

## Frecuencia y retención (esquema abuelo-padre-hijo)

| Tipo | Cuándo | Se conservan | Ubicación |
|---|---|---|---|
| Diario | Todos los días a las 23:00, después del cierre | 7 | Almacenamiento del servidor y copia externa |
| Semanal | Domingo, 23:00 | 4 | Copia externa |
| Mensual | Último día del mes | 12 | Copia externa |
| Antes de migrar | Antes de cada `prisma migrate deploy` o de cambios manuales en la base | Hasta el siguiente mensual | Copia externa |

**Regla 3-2-1:** 3 copias (la base viva, el dump local y la copia externa), en 2 medios distintos y 1 fuera del proveedor de la base (por ejemplo, la carpeta OneDrive o Google Drive del Administrador).

Los dumps contienen datos de clientes y hashes de contraseñas, así que se **cifran** antes de subirse. Por ejemplo, con `7z a -p -mhe=on` o `gpg -c`, guardando la clave en el gestor de contraseñas.

## Procedimiento de respaldo

### Desarrollo y local (Docker)

```bash
# Respaldo comprimido en formato personalizado de PostgreSQL
docker compose exec -T postgres pg_dump -U postgres -d ferreteria -Fc > respaldos/ferreteria_$(date +%Y%m%d_%H%M).dump
```

### Producción (Supabase)

1. **Respaldo del proveedor:** confirmen en el panel de Supabase (Database → Backups) qué incluye su plan. Los planes pagos hacen respaldos diarios automáticos; en el plan gratuito no cuenten con eso.
2. **Respaldo propio (obligatorio en cualquier plan):** usen la conexión **directa** (`DIRECT_URL`), no la del pooler:
   ```bash
   pg_dump "$DIRECT_URL" -Fc --no-owner --no-acl -f ferreteria_$(date +%Y%m%d).dump
   ```
   Prográmenlo con el Programador de tareas de Windows, un cron job de Render o una GitHub Action con el secreto `DIRECT_URL`. Al final del script, borren los dumps que excedan la retención.
3. **Antes de cada despliegue con migraciones:** ejecuten el mismo `pg_dump` antes del `migrate deploy`, o agréguenlo al `preDeployCommand` de `render.yaml`.

### Verificación de cada respaldo

- El archivo pesa más de 0 bytes y `pg_restore --list archivo.dump` lo lee sin errores.
- Registren la fecha, el tamaño y el resultado en una bitácora (una hoja simple alcanza).
- Si un respaldo diario falla, se avisa al Administrador ese mismo día.

## Procedimiento de restauración

1. **Detener las escrituras:** pongan la API en mantenimiento (detengan el servicio en Render) para que nadie registre ventas a medias.
2. **Elegir el respaldo:** el más reciente que esté sano, o el anterior al incidente si el problema son datos corruptos o borrados.
3. **Restaurar en una base nueva**, nunca encima de la original, para poder volver atrás:
   ```bash
   createdb -h HOST -U USUARIO ferreteria_restaurada
   pg_restore -h HOST -U USUARIO -d ferreteria_restaurada --no-owner --no-acl archivo.dump
   ```
4. **Validar** con consultas de control y comparar con el último reporte conocido:
   ```sql
   SELECT count(*) FROM "Sale";
   SELECT sum(total) FROM "Sale" WHERE "createdAt" >= date_trunc('month', now());
   SELECT sum(stock) FROM "Product";
   SELECT max("createdAt") FROM "StockMovement";  -- debe coincidir con el momento del respaldo
   ```
5. **Apuntar la API** a la base restaurada (actualicen `DATABASE_URL` y `DIRECT_URL`), ejecuten `prisma migrate deploy` si el respaldo es de una versión anterior, y vuelvan a iniciar.
6. **Recargar lo perdido:** con las notas de venta en papel, registren las operaciones posteriores al respaldo.
7. **Registrar el incidente:** causa, respaldo usado, tiempo total (contra el RTO) y datos perdidos (contra el RPO).

## Prueba mensual de restauración

El primer lunes de cada mes, el responsable restaura el último respaldo semanal en una base temporal (local con Docker), ejecuta las consultas del paso 4, mide el tiempo y lo anota. La prueba falla si toma más de 4 h, si algún conteo no coincide o si el archivo no se puede leer.

## Responsables

| Tarea | Responsable | Respaldo de la persona |
|---|---|---|
| Configurar y vigilar los respaldos automáticos | *(a definir por el equipo)* | |
| Custodiar las claves y los secretos | Administrador de Five Stick | |
| Prueba mensual de restauración | *(a definir)* | |
| Decidir restaurar ante un incidente | Administrador de Five Stick | |

## Pendientes para activar el plan

- [ ] Acordar el RPO y el RTO con el Administrador (preguntas de [`REQUISITOS-NO-FUNCIONALES.md`](REQUISITOS-NO-FUNCIONALES.md)).
- [ ] Crear el proyecto de Supabase y verificar qué respaldos incluye su plan.
- [ ] Programar el `pg_dump` diario con cifrado y copia externa.
- [ ] Agregar el respaldo previo a las migraciones en `render.yaml`.
- [ ] Ejecutar la primera prueba de restauración y registrar el resultado.
- [ ] Mover el `.eap` y el Excel a una carpeta compartida del equipo.
