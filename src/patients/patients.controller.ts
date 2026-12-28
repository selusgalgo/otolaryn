import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
  Res,
  StreamableFile,
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import type { Response } from 'express';
import { memoryStorage } from 'multer';
import { AccessLogService } from '../access-log/access-log.service';
import { AntecedenteType } from '../antecedentes/entities/antecedente-type.entity';
import { MAX_IMPORT_FILE_BYTES } from '../shared/spreadsheet-import.util';
import { CurrentUser } from '../iam/current-user.decorator';
import type { CurrentUserPayload } from '../iam/current-user.decorator';
import { JwtAuthGuard } from '../iam/jwt-auth.guard';
import { Roles } from '../iam/roles.decorator';
import { RolesGuard } from '../iam/roles.guard';
import { TenancyContext } from '../tenancy/tenancy-context';
import { TenantContextInterceptor } from '../tenancy/tenant-context.interceptor';
import { BulkDeletePatientsDto } from './dto/bulk-delete-patients.dto';
import { CreatePatientDto } from './dto/create-patient.dto';
import { ExportPatientsQueryDto } from './dto/export-patients-query.dto';
import { ListPatientsQueryDto } from './dto/list-patients-query.dto';
import { UpdatePatientDto } from './dto/update-patient.dto';
import type {
  AntecedenteTypeOption,
  FieldMapping,
  UpdateFieldMapping,
} from './patients-csv.util';
import {
  buildPatientsExport,
  isSupportedImportFile,
  parsePatientsFile,
  parsePatientsUpdateFile,
  previewPatientsFile,
  previewPatientsUpdateFile,
} from './patients-csv.util';
import { PatientsService } from './patients.service';

// Conservative on purpose: a real legacy row needs several sequential DB
// round trips (aseguradora lookup, patient insert, antecedentes insert),
// and this batch still has to finish comfortably inside the request
// timeout even on a slow connection to the database.
const IMPORT_BATCH_SIZE = 100;

@Controller('patients')
@UseGuards(JwtAuthGuard, RolesGuard)
@UseInterceptors(TenantContextInterceptor)
@Roles('admin', 'profesional', 'recepcion')
export class PatientsController {
  constructor(
    private readonly patients: PatientsService,
    private readonly tenancyContext: TenancyContext,
    private readonly accessLog: AccessLogService,
  ) {}

  // Read directly via TenancyContext rather than injecting
  // AntecedentesService — AntecedentesModule already imports
  // PatientsModule (for PatientsService), so the other direction would be
  // a circular module dependency. Only active types are offered as import
  // targets, same as the patient-facing checklist (see
  // PatientAntecedentesCard) — a deactivated antecedente shouldn't be
  // newly assigned via import either. None for recepcion: it can't read or
  // write antecedentes anywhere else, so importing can't be the way in.
  private async importableAntecedenteTypes(
    user: CurrentUserPayload,
  ): Promise<AntecedenteTypeOption[]> {
    if (user.role === 'recepcion') return [];
    const types = await this.tenancyContext.manager
      .getRepository(AntecedenteType)
      .find({ where: { active: true } });
    return types.map((t) => ({ id: t.id, name: t.name, category: t.category }));
  }

  @Get()
  async findAll(
    @Query() query: ListPatientsQueryDto,
    @CurrentUser() user: CurrentUserPayload,
  ) {
    const result = await this.patients.findAll(
      query.page,
      query.pageSize,
      query.search,
      query.sortBy,
      query.sortDir,
    );
    if (!query.withNextAppointment) return result;
    return {
      ...result,
      data: await this.patients.withNextAppointment(result.data, user),
    };
  }

  // Must come before @Get(':id') — Express matches routes in registration
  // order, so "export" would otherwise be captured as :id (and rejected by
  // ParseUUIDPipe) instead of ever reaching this handler. profesional
  // excluded from here down (export/import/import-update) — bulk data
  // operations on the whole patient list are an admin/recepcion thing,
  // not a clinical one.
  @Get('export')
  @Roles('admin', 'recepcion')
  async export(
    @Query() query: ExportPatientsQueryDto,
    @Res({ passthrough: true }) res: Response,
  ): Promise<StreamableFile> {
    const patients = await this.patients.findAllForExport(query.search);
    const { buffer, contentType, filename } = buildPatientsExport(
      patients,
      query.format,
    );
    res.set({
      'Content-Type': contentType,
      'Content-Disposition': `attachment; filename="${filename}"`,
    });
    return new StreamableFile(buffer);
  }

  // La ficha (y las páginas que la piden para enseñar los datos del paciente:
  // nueva consulta, primera ficha, la cita): queda en el registro de accesos.
  // Las listas y los buscadores no lo piden: usan sus propios endpoints.
  @Get(':id')
  async findOne(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() user: CurrentUserPayload,
  ) {
    const patient = await this.patients.findOneWithFirstConsultationDate(id);
    await this.accessLog.record(user, { action: 'ficha', patientId: id });
    return patient;
  }

  @Post()
  create(
    @Body() dto: CreatePatientDto,
    @CurrentUser() user: CurrentUserPayload,
  ) {
    return this.patients.create(dto, 'manual', user.userId);
  }

  // Paso 1 del asistente de importación: no crea nada — solo lee las
  // cabeceras reales del fichero, unas filas de muestra y un mapeo
  // sugerido, para que la persona confirme (o corrija) a qué campo
  // nuestro corresponde cada columna antes de importar de verdad. Un
  // fichero de otro sistema (p. ej. NUMHISTORIA del programa legado) no
  // encaja con ninguna sugerencia, que es justo el caso que este paso
  // existe para cubrir.
  @Post('import/preview')
  @Roles('admin', 'recepcion')
  @UseInterceptors(
    FileInterceptor('file', {
      storage: memoryStorage(),
      limits: { fileSize: MAX_IMPORT_FILE_BYTES },
    }),
  )
  async preview(
    @CurrentUser() user: CurrentUserPayload,
    @UploadedFile() file?: Express.Multer.File,
  ) {
    if (!file) {
      throw new BadRequestException('No se ha recibido ningún fichero');
    }
    if (!isSupportedImportFile(file.originalname)) {
      throw new BadRequestException(
        'Formato no admitido — sube un fichero .csv, .xls o .xlsx',
      );
    }
    return await previewPatientsFile(
      file.buffer,
      file.originalname,
      await this.importableAntecedenteTypes(user),
    );
  }

  @Post('import')
  @Roles('admin', 'recepcion')
  @UseInterceptors(
    FileInterceptor('file', {
      storage: memoryStorage(),
      limits: { fileSize: MAX_IMPORT_FILE_BYTES },
    }),
  )
  async import(
    @CurrentUser() user: CurrentUserPayload,
    @UploadedFile() file?: Express.Multer.File,
    @Body('mapping') mappingJson?: string,
  ) {
    if (!file) {
      throw new BadRequestException('No se ha recibido ningún fichero');
    }
    if (!isSupportedImportFile(file.originalname)) {
      throw new BadRequestException(
        'Formato no admitido — sube un fichero .csv, .xls o .xlsx',
      );
    }

    // Sin mapeo explícito, parsePatientsFile recae en la detección
    // automática de siempre — mantiene la llamada retrocompatible para
    // quien no pase por el asistente (tests existentes, una futura
    // integración sin UI).
    let mapping: FieldMapping | undefined;
    if (mappingJson) {
      try {
        mapping = JSON.parse(mappingJson) as FieldMapping;
      } catch {
        throw new BadRequestException(
          'El mapeo de columnas no es un JSON válido',
        );
      }
    }

    const { rows, missingColumns } = await parsePatientsFile(
      file.buffer,
      file.originalname,
      mapping,
      await this.importableAntecedenteTypes(user),
    );
    if (missingColumns.length > 0) {
      throw new BadRequestException(
        `Faltan columnas obligatorias en el fichero: ${missingColumns.join(', ')}`,
      );
    }
    // Returns immediately with a jobId — the rows themselves don't get
    // created until the frontend drives .../import/:jobId/continue in a
    // loop (see ImportJobsService). A single request importing thousands
    // of legacy rows one by one is exactly what used to blow through
    // the request timeout.
    return this.patients.startBulkImportJob(rows);
  }

  // Processes up to IMPORT_BATCH_SIZE not-yet-seen rows of this job and
  // reports progress — called repeatedly by the import dialog (roughly
  // once per animation frame of the progress bar) until status is
  // 'completed'.
  @Post('import/:jobId/continue')
  @Roles('admin', 'recepcion')
  continueImport(@Param('jobId', ParseUUIDPipe) jobId: string) {
    return this.patients.continueBulkImportJob(jobId, IMPORT_BATCH_SIZE);
  }

  // Misma mecánica que la importación de pacientes nuevos (preview ->
  // job -> continue en bucle), pero para actualizar pacientes ya
  // existentes: solo toca Primera consulta y antecedentes, localizando al
  // paciente por su Nº de historia — ver PatientsService.updateRow.
  @Post('import-update/preview')
  @Roles('admin', 'recepcion')
  @UseInterceptors(
    FileInterceptor('file', {
      storage: memoryStorage(),
      limits: { fileSize: MAX_IMPORT_FILE_BYTES },
    }),
  )
  async previewUpdate(
    @CurrentUser() user: CurrentUserPayload,
    @UploadedFile() file?: Express.Multer.File,
  ) {
    if (!file) {
      throw new BadRequestException('No se ha recibido ningún fichero');
    }
    if (!isSupportedImportFile(file.originalname)) {
      throw new BadRequestException(
        'Formato no admitido — sube un fichero .csv, .xls o .xlsx',
      );
    }
    return await previewPatientsUpdateFile(
      file.buffer,
      file.originalname,
      await this.importableAntecedenteTypes(user),
    );
  }

  @Post('import-update')
  @Roles('admin', 'recepcion')
  @UseInterceptors(
    FileInterceptor('file', {
      storage: memoryStorage(),
      limits: { fileSize: MAX_IMPORT_FILE_BYTES },
    }),
  )
  async importUpdate(
    @CurrentUser() user: CurrentUserPayload,
    @UploadedFile() file?: Express.Multer.File,
    @Body('mapping') mappingJson?: string,
  ) {
    if (!file) {
      throw new BadRequestException('No se ha recibido ningún fichero');
    }
    if (!isSupportedImportFile(file.originalname)) {
      throw new BadRequestException(
        'Formato no admitido — sube un fichero .csv, .xls o .xlsx',
      );
    }

    let mapping: UpdateFieldMapping | undefined;
    if (mappingJson) {
      try {
        mapping = JSON.parse(mappingJson) as UpdateFieldMapping;
      } catch {
        throw new BadRequestException(
          'El mapeo de columnas no es un JSON válido',
        );
      }
    }

    const { rows, missingColumns } = await parsePatientsUpdateFile(
      file.buffer,
      file.originalname,
      mapping,
      await this.importableAntecedenteTypes(user),
    );
    if (missingColumns.length > 0) {
      throw new BadRequestException(
        `Faltan columnas obligatorias en el fichero: ${missingColumns.join(', ')}`,
      );
    }
    return this.patients.startBulkUpdateJob(rows);
  }

  @Post('import-update/:jobId/continue')
  @Roles('admin', 'recepcion')
  continueImportUpdate(@Param('jobId', ParseUUIDPipe) jobId: string) {
    return this.patients.continueBulkUpdateJob(jobId, IMPORT_BATCH_SIZE);
  }

  @Patch(':id')
  update(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdatePatientDto,
    @CurrentUser() user: CurrentUserPayload,
  ) {
    return this.patients.update(id, dto, user.userId);
  }

  // Bulk version of the same "dar de baja" below (a POST, not DELETE — a
  // DELETE carrying a body is poorly supported by proxies/clients, and
  // this is a list-selection action, not addressing one resource by URL).
  // Same role restriction, reused as-is — see PatientsService.bulkSoftDelete.
  @Post('bulk-delete')
  @Roles('admin')
  @HttpCode(HttpStatus.OK)
  bulkRemove(@Body() dto: BulkDeletePatientsDto) {
    return this.patients.bulkSoftDelete(dto.ids);
  }

  // profesional/recepcion excluded on purpose — discharging a patient is
  // an admin-only decision, not a clinical or front-desk one.
  @Delete(':id')
  @Roles('admin')
  @HttpCode(HttpStatus.NO_CONTENT)
  async remove(@Param('id', ParseUUIDPipe) id: string): Promise<void> {
    await this.patients.softDelete(id);
  }
}
