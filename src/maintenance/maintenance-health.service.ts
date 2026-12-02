import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { statfs } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { DataSource } from 'typeorm';
import { MaintenanceService } from './maintenance.service';

export type HealthStatus = 'ok' | 'warning' | 'error';

export interface HealthCheck {
  key: 'database' | 'backup' | 'disk' | 'maintenance';
  label: string;
  status: HealthStatus;
  detail: string;
  // Qué hacer si no está bien. Vacío cuando todo va bien.
  action: string;
}

const DAY_MS = 24 * 60 * 60 * 1000;

function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T> {
  return Promise.race([
    promise,
    new Promise<T>((_, reject) =>
      setTimeout(() => reject(new Error('timeout')), ms).unref(),
    ),
  ]);
}

// La carpeta de adjuntos puede no existir aún: se mide el disco de la
// carpeta existente más cercana, que es el mismo.
async function statfsNearest(path: string) {
  for (let current = path; ; current = dirname(current)) {
    try {
      return await statfs(current);
    } catch (error) {
      if (dirname(current) === current) throw error;
    }
  }
}

// "Salud operativa" al estilo de Verania, reducida a lo que tiene Mederi:
// base de datos, copia diaria, disco y el propio fichero de mantenimiento.
// Cada comprobación es independiente: si una falla, las demás se muestran.
@Injectable()
export class MaintenanceHealthService {
  constructor(
    private readonly dataSource: DataSource,
    private readonly maintenance: MaintenanceService,
    private readonly config: ConfigService,
  ) {}

  async checks(now: Date = new Date()): Promise<HealthCheck[]> {
    const database = await this.database();
    return [
      database,
      database.status === 'error'
        ? {
            key: 'backup',
            label: 'Copia diaria',
            status: 'warning',
            detail: 'No se puede consultar sin base de datos.',
            action: 'Resuelve primero la base de datos.',
          }
        : await this.backup(now),
      await this.disk(),
      this.maintenanceFile(),
    ];
  }

  private async database(): Promise<HealthCheck> {
    const started = Date.now();
    try {
      await withTimeout(this.dataSource.query('SELECT 1'), 3000);
      return {
        key: 'database',
        label: 'Base de datos',
        status: 'ok',
        detail: `Responde en ${Date.now() - started} ms.`,
        action: '',
      };
    } catch {
      return {
        key: 'database',
        label: 'Base de datos',
        status: 'error',
        detail: 'PostgreSQL no responde.',
        action:
          'Revisa el servicio de PostgreSQL en el servidor. Si va a tardar, pon la plataforma en mantenimiento.',
      };
    }
  }

  private async backup(now: Date): Promise<HealthCheck> {
    const label = 'Copia diaria';
    try {
      const [last] = (await withTimeout(
        this.dataSource.query(
          `SELECT status, started_at, finished_at, tenant_count, success_count
             FROM iam.backup_runs WHERE mode = 'daily'
            ORDER BY started_at DESC LIMIT 1`,
        ),
        3000,
      )) as Array<{
        status: 'running' | 'succeeded' | 'partial' | 'failed';
        started_at: Date;
        tenant_count: number;
        success_count: number;
      }>;
      if (!last) {
        return {
          key: 'backup',
          label,
          status: 'warning',
          detail: 'Todavía no se ha hecho ninguna copia diaria.',
          action: 'Revisa la configuración en Copias.',
        };
      }
      const startedAt = new Date(last.started_at);
      const when = startedAt.toLocaleString('es-ES', {
        dateStyle: 'medium',
        timeStyle: 'short',
        timeZone: 'Europe/Madrid',
      });
      // La copia es diaria: más de 26 h sin una nueva significa que no se
      // ha ejecutado la última.
      if (now.getTime() - startedAt.getTime() > DAY_MS + 2 * 60 * 60 * 1000) {
        return {
          key: 'backup',
          label,
          status: 'error',
          detail: `La última copia diaria es del ${when}.`,
          action:
            'Comprueba en Copias que el bucket responde y que la API ha estado en marcha a la hora de la copia.',
        };
      }
      switch (last.status) {
        case 'succeeded':
          return {
            key: 'backup',
            label,
            status: 'ok',
            detail: `${when}: ${last.success_count} clínicas copiadas.`,
            action: '',
          };
        case 'running':
          return {
            key: 'backup',
            label,
            status: 'ok',
            detail: `En curso desde ${when}.`,
            action: '',
          };
        case 'partial':
          return {
            key: 'backup',
            label,
            status: 'warning',
            detail: `${when}: ${last.success_count} de ${last.tenant_count} clínicas copiadas.`,
            action:
              'Mira en Copias qué clínicas fallaron y lanza una copia manual.',
          };
        default:
          return {
            key: 'backup',
            label,
            status: 'error',
            detail: `La copia del ${when} falló.`,
            action: 'Revisa el error en Copias y lanza una copia manual.',
          };
      }
    } catch {
      return {
        key: 'backup',
        label,
        status: 'warning',
        detail: 'No se ha podido consultar el historial de copias.',
        action: 'Revisa los registros de la API.',
      };
    }
  }

  private async disk(): Promise<HealthCheck> {
    const path = resolve(
      this.config.get<string>('ATTACHMENTS_DIR', './storage/attachments'),
    );
    try {
      const stats = await statfsNearest(path);
      const free = Number(stats.bavail) * Number(stats.bsize);
      const total = Number(stats.blocks) * Number(stats.bsize);
      const percent = total > 0 ? Math.round((free / total) * 100) : 0;
      const gb = (free / 1024 ** 3).toFixed(1);
      const status: HealthStatus =
        percent < 10 ? 'error' : percent < 20 ? 'warning' : 'ok';
      return {
        key: 'disk',
        label: 'Espacio en disco',
        status,
        detail: `${gb} GB libres (${percent} %) donde se guardan los adjuntos.`,
        action:
          status === 'ok'
            ? ''
            : 'Libera espacio en el servidor: copias locales antiguas, registros o temporales.',
      };
    } catch {
      return {
        key: 'disk',
        label: 'Espacio en disco',
        status: 'warning',
        detail: 'No se ha podido medir el espacio libre.',
        action: 'Revisa la carpeta de adjuntos en el servidor.',
      };
    }
  }

  private maintenanceFile(): HealthCheck {
    const state = this.maintenance.state();
    return state.revision === -1
      ? {
          key: 'maintenance',
          label: 'Estado de mantenimiento',
          status: 'error',
          detail:
            'El fichero de estado no se puede leer y la plataforma está cerrada por seguridad.',
          action: `Revisa ${this.maintenance.statePath} y restablece el servicio.`,
        }
      : {
          key: 'maintenance',
          label: 'Estado de mantenimiento',
          status: state.mode === 'normal' ? 'ok' : 'warning',
          detail:
            state.mode === 'normal'
              ? 'Sin avisos ni restricciones.'
              : 'Hay un aviso o una restricción activa.',
          action: '',
        };
  }
}
