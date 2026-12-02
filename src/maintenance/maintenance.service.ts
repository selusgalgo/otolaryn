import { ConflictException, Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { resolve } from 'node:path';
import {
  DEFAULT_MAINTENANCE_STATE_PATH,
  MaintenanceActor,
  MaintenanceHistoryEntry,
  MaintenanceNotice,
  MaintenanceRevisionConflict,
  MaintenanceState,
  MaintenanceUpdate,
  noticeFor,
  readMaintenanceHistory,
  readMaintenanceState,
  writeMaintenanceState,
} from './maintenance-state';

@Injectable()
export class MaintenanceService {
  readonly statePath: string;

  constructor(config: ConfigService) {
    this.statePath = resolve(
      config.get<string>(
        'MAINTENANCE_STATE_PATH',
        DEFAULT_MAINTENANCE_STATE_PATH,
      ),
    );
  }

  // Se lee en cada petición, sin caché: el fichero ocupa unos cientos de
  // bytes y así un cambio hecho desde la consola del servidor se aplica al
  // instante, sin reiniciar la API.
  state(): MaintenanceState {
    return readMaintenanceState(this.statePath);
  }

  history(): MaintenanceHistoryEntry[] {
    return readMaintenanceHistory(this.statePath);
  }

  notice(tenantId: string | null): MaintenanceNotice | null {
    return noticeFor(this.state(), tenantId);
  }

  update(update: MaintenanceUpdate, actor: MaintenanceActor): MaintenanceState {
    try {
      return writeMaintenanceState(this.statePath, update, actor);
    } catch (error) {
      if (error instanceof MaintenanceRevisionConflict) {
        throw new ConflictException(error.message);
      }
      throw error;
    }
  }
}
