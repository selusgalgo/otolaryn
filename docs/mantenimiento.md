# Mantenimiento de la plataforma

Superadmin → **Mantenimiento** (`/platform/maintenance`). Sigue el modelo de
"Incidencias y mantenimiento" de Verania, adaptado a Mederi.

## Modos

| Modo                    | Clínicas                                                                                        | Superadmin |
| ----------------------- | ----------------------------------------------------------------------------------------------- | ---------- |
| Funcionamiento normal   | Sin aviso                                                                                       | —          |
| Aviso sin restricciones | Banner arriba, todo funciona                                                                    | —          |
| Solo consulta           | Banner; pueden ver pacientes, historias y agenda, pero la API rechaza cualquier escritura (503) | Todo       |
| Mantenimiento           | Pantalla de mantenimiento; la API rechaza todo (503)                                            | Todo       |

- Alcance: todas las clínicas o solo las elegidas.
- Siempre siguen abiertos: inicio y cierre de sesión (`/auth/*`), la
  superadministración (`/platform/*`, incluidas las copias), el aviso
  (`/maintenance/status`) y `/`.
- Motivo interno obligatorio (8+ caracteres): queda en el historial con el
  responsable; las clínicas no lo ven.
- "Próxima actualización" es informativa: la reapertura es siempre manual.
- Las pantallas abiertas se enteran en menos de 30 s, sin recargar.
- Los webhooks de WhatsApp reciben 503 en mantenimiento general y Meta los
  reintenta después.

## Dónde se guarda

Un JSON en disco, no en la base de datos, para poder cambiarlo aunque
PostgreSQL esté caído:

- `MAINTENANCE_STATE_PATH` (por defecto `./storage/maintenance/state.json`,
  relativo a la carpeta desde la que arranca la API) con permisos 0600.
- `history.jsonl` al lado, con cada cambio (antes y después).
- Si el fichero existe pero está dañado, la plataforma se cierra en
  mantenimiento por seguridad hasta que la superadministración la reabra.

## Desde la consola del servidor

Desde la carpeta de la API, con la misma `MAINTENANCE_STATE_PATH` que el
servicio:

```bash
# Ver el estado (y la revisión actual)
node dist/maintenance/maintenance-cli.js

# Poner en mantenimiento (revision = la que muestra el comando anterior)
node dist/maintenance/maintenance-cli.js maintenance --revision=3 \
  --title="Mantenimiento programado" \
  --message="Estamos actualizando Mederi. Volvemos en 20 minutos." \
  --reason="Despliegue de la versión X"

# Reabrir
node dist/maintenance/maintenance-cli.js normal --revision=4 --reason="Despliegue comprobado"
```

Los cambios se aplican al instante, sin reiniciar la API.

## Salud del servicio

La misma página comprueba al abrirse: base de datos, última copia diaria
(error si tiene más de 26 h), espacio libre en el disco de los adjuntos y que
el fichero de estado se puede leer.
