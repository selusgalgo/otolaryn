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
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { memoryStorage } from 'multer';
import { AccessLogService } from '../access-log/access-log.service';
import { CurrentUser } from '../iam/current-user.decorator';
import { MAX_IMPORT_FILE_BYTES } from '../shared/spreadsheet-import.util';
import type { CurrentUserPayload } from '../iam/current-user.decorator';
import { JwtAuthGuard } from '../iam/jwt-auth.guard';
import { Roles } from '../iam/roles.decorator';
import { RolesGuard } from '../iam/roles.guard';
import { TenantContextInterceptor } from '../tenancy/tenant-context.interceptor';
import {
  distinctDoctorNames,
  isSupportedImportFile,
  parseClinicalEntriesFile,
  previewClinicalEntriesFile,
} from './clinical-entries-csv.util';
import type { ClinicalEntryFieldMapping } from './clinical-entries-csv.util';
import { ClinicalEntriesService } from './clinical-entries.service';
import { CreateClinicalEntryDto } from './dto/create-clinical-entry.dto';
import { DefaultPractitionerQueryDto } from './dto/default-practitioner-query.dto';
import { ListClinicalEntriesQueryDto } from './dto/list-clinical-entries-query.dto';
import { ClinicalEntryAddendaService } from './clinical-entry-addenda.service';
import { ClinicalEntryDraftsService } from './clinical-entry-drafts.service';
import { CreateClinicalEntryAddendumDto } from './dto/create-clinical-entry-addendum.dto';
import { ReassignClinicalEntryDto } from './dto/reassign-clinical-entry.dto';

// See PatientsController's own IMPORT_BATCH_SIZE — same reasoning,
// same value.
const IMPORT_BATCH_SIZE = 100;

function parseJsonBody<T>(
  json: string | undefined,
  label: string,
): T | undefined {
  if (!json) return undefined;
  try {
    return JSON.parse(json) as T;
  } catch {
    throw new BadRequestException(`${label} no es un JSON válido`);
  }
}

// Fase 2: una consulta cerrada (firmada o anterior a la firma) ya no se edita
// ni se elimina — PATCH y DELETE responden 409 con el motivo — y los cambios se
// añaden como adendas. Un administrador puede reasignar un borrador a otro
// profesional (queda registrado).
//
// recepcion can list a patient's consultas (date and doctor, without their
// clinical content — see redactClinicalContentFor) and print their PDFs, but
// never create, import, edit or delete — those stay admin/profesional
// (delete admin-only) — same clinical-authorship boundary as before, just
// no longer a blanket "no access at all" for this role.
@Controller()
@UseGuards(JwtAuthGuard, RolesGuard)
@UseInterceptors(TenantContextInterceptor)
@Roles('admin', 'profesional')
export class ClinicalEntriesController {
  constructor(
    private readonly clinicalEntries: ClinicalEntriesService,
    private readonly addenda: ClinicalEntryAddendaService,
    private readonly drafts: ClinicalEntryDraftsService,
    private readonly accessLog: AccessLogService,
  ) {}

  @Post('patients/:patientId/clinical-entries')
  create(
    @Param('patientId', ParseUUIDPipe) patientId: string,
    @CurrentUser() user: CurrentUserPayload,
    @Body() dto: CreateClinicalEntryDto,
  ) {
    return this.clinicalEntries.create(patientId, user, dto);
  }

  // Selector «Profesional responsable»: quién puede serlo y cuál dejar elegido
  // (el de la cita del paciente ese día o, si no hay, el usuario actual si
  // pasa consulta — ver ClinicalEntryPractitionerService). La API vuelve a
  // aplicar la misma regla al guardar.
  @Get('patients/:patientId/clinical-entries/responsible-options')
  responsibleOptions(
    @Param('patientId', ParseUUIDPipe) patientId: string,
    @Query() query: DefaultPractitionerQueryDto,
    @CurrentUser() user: CurrentUserPayload,
  ) {
    return this.clinicalEntries.responsibleOptions(
      patientId,
      query.visitDate,
      user,
    );
  }

  @Get('patients/:patientId/clinical-entries')
  @Roles('admin', 'profesional', 'recepcion')
  findAllForPatient(
    @Param('patientId', ParseUUIDPipe) patientId: string,
    @Query() query: ListClinicalEntriesQueryDto,
    @CurrentUser() user: CurrentUserPayload,
  ) {
    return this.clinicalEntries.findAllForPatient(
      patientId,
      query.page,
      query.pageSize,
      user,
    );
  }

  // Sugerencias del campo "Doctor que lo envía" (ver
  // ClinicalEntriesService.findReferringDoctors). Declarada antes de
  // clinical-entries/:id para que esa ruta no la capture.
  @Get('clinical-entries/referring-doctors')
  findReferringDoctors() {
    return this.clinicalEntries.findReferringDoctors();
  }

  // Paso 1 del asistente de importación de Consultas: mismo patrón que
  // /patients/import/preview — lee columnas y unas filas de muestra sin
  // crear nada, para que la persona confirme el mapeo (incluida qué
  // columna es NUMHISTORIA/Aseguradora/Doctor) antes de importar de
  // verdad. profesional excluido de aquí en adelante (import/doctors/
  // import/import/continue) — importar en bloque es cosa de admin, no una
  // acción clínica del día a día.
  @Post('clinical-entries/import/preview')
  @Roles('admin')
  @UseInterceptors(
    FileInterceptor('file', {
      storage: memoryStorage(),
      limits: { fileSize: MAX_IMPORT_FILE_BYTES },
    }),
  )
  async preview(@UploadedFile() file?: Express.Multer.File) {
    if (!file) {
      throw new BadRequestException('No se ha recibido ningún fichero');
    }
    if (!isSupportedImportFile(file.originalname)) {
      throw new BadRequestException(
        'Formato no admitido — sube un fichero .csv, .xls o .xlsx',
      );
    }
    const { template, fields } =
      await this.clinicalEntries.getConsultationConfig();
    return await previewClinicalEntriesFile(
      file.buffer,
      file.originalname,
      template,
      fields,
    );
  }

  // Paso 2: una vez confirmado el mapeo (y por tanto qué columna es
  // DOCTOR), devuelve cada nombre de médico distinto que aparece en el
  // fichero *entero* — no solo la muestra del preview — para que la
  // persona elija a qué profesional corresponde cada uno antes de
  // importar. Vacío si no se mapeó ninguna columna de doctor.
  @Post('clinical-entries/import/doctors')
  @Roles('admin')
  @UseInterceptors(
    FileInterceptor('file', {
      storage: memoryStorage(),
      limits: { fileSize: MAX_IMPORT_FILE_BYTES },
    }),
  )
  async importDoctors(
    @UploadedFile() file?: Express.Multer.File,
    @Body('mapping') mappingJson?: string,
  ) {
    if (!file) {
      throw new BadRequestException('No se ha recibido ningún fichero');
    }
    const mapping = parseJsonBody<ClinicalEntryFieldMapping>(
      mappingJson,
      'El mapeo de columnas',
    );
    return {
      doctorNames: await distinctDoctorNames(
        file.buffer,
        file.originalname,
        mapping ?? {},
      ),
    };
  }

  // Paso 3: la importación real — patientLegacyId relaciona cada fila con
  // un paciente ya importado por NUMHISTORIA (nunca por nombre), y
  // doctorMapping (nombre del fichero -> id de usuario, confirmado en el
  // paso anterior) resuelve el autor de cada consulta.
  @Post('clinical-entries/import')
  @Roles('admin')
  @UseInterceptors(
    FileInterceptor('file', {
      storage: memoryStorage(),
      limits: { fileSize: MAX_IMPORT_FILE_BYTES },
    }),
  )
  async import(
    @UploadedFile() file?: Express.Multer.File,
    @Body('mapping') mappingJson?: string,
    @Body('doctorMapping') doctorMappingJson?: string,
  ) {
    if (!file) {
      throw new BadRequestException('No se ha recibido ningún fichero');
    }
    if (!isSupportedImportFile(file.originalname)) {
      throw new BadRequestException(
        'Formato no admitido — sube un fichero .csv, .xls o .xlsx',
      );
    }
    const mapping = parseJsonBody<ClinicalEntryFieldMapping>(
      mappingJson,
      'El mapeo de columnas',
    );
    const doctorMapping =
      parseJsonBody<Record<string, string>>(
        doctorMappingJson,
        'La asignación de profesionales',
      ) ?? {};

    // Solo los campos de la plantilla de la clínica pasan a las filas — un
    // campo de otra plantilla se ignora aunque venga mapeado.
    const { template, fields } =
      await this.clinicalEntries.getConsultationConfig();
    const { rows, missingColumns } = await parseClinicalEntriesFile(
      file.buffer,
      file.originalname,
      mapping,
      template,
      fields,
    );
    if (missingColumns.length > 0) {
      throw new BadRequestException(
        `Faltan columnas obligatorias en el fichero: ${missingColumns.join(', ')}`,
      );
    }
    // Returns immediately with a jobId — see
    // PatientsController.import/PatientsController.continueImport for why
    // (same 300s-timeout problem, same fix).
    return this.clinicalEntries.startBulkImportJob(rows, doctorMapping);
  }

  @Post('clinical-entries/import/:jobId/continue')
  @Roles('admin')
  continueImport(@Param('jobId', ParseUUIDPipe) jobId: string) {
    return this.clinicalEntries.continueBulkImportJob(jobId, IMPORT_BATCH_SIZE);
  }

  @Get('clinical-entries/:id')
  @Roles('admin', 'profesional', 'recepcion')
  // Abrir una consulta queda en el registro de accesos (también recepción, que
  // la recibe sin el contenido clínico).
  async findOne(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() user: CurrentUserPayload,
  ) {
    const entry = await this.clinicalEntries.findOneVisibleTo(id, user);
    await this.accessLog.record(user, {
      action: 'consulta',
      patientId: entry.patientId,
      clinicalEntryId: entry.id,
    });
    return entry;
  }

  // Ya no se edita en el sitio: 409 con el motivo (usa una adenda).
  @Patch('clinical-entries/:id')
  update(@Param('id', ParseUUIDPipe) id: string) {
    return this.clinicalEntries.update(id);
  }

  // Adendas de una consulta cerrada: las leen y las añaden profesionales y
  // administradores (no Recepción: es contenido clínico).
  @Get('clinical-entries/:id/addenda')
  findAddenda(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() user: CurrentUserPayload,
  ) {
    return this.addenda.list(id, user);
  }

  @Post('clinical-entries/:id/addenda')
  addAddendum(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() user: CurrentUserPayload,
    @Body() dto: CreateClinicalEntryAddendumDto,
  ) {
    return this.addenda.create(id, user, dto);
  }

  // Reasignar un borrador a otro profesional: solo administradores, con motivo.
  @Post('clinical-entries/:id/reassign')
  @Roles('admin')
  reassign(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() user: CurrentUserPayload,
    @Body() dto: ReassignClinicalEntryDto,
  ) {
    return this.drafts.reassign(id, user, dto.practitionerId, dto.reason);
  }

  // Historial de reasignaciones (quién, cuándo, por qué, de quién a quién).
  @Get('clinical-entries/:id/reassignments')
  async findReassignments(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() user: CurrentUserPayload,
  ) {
    await this.clinicalEntries.findOneVisibleTo(id, user);
    return this.drafts.findReassignments(id);
  }

  // Quién editó la consulta, cuándo y qué cambió. Solo administradores.
  @Get('clinical-entries/:id/revisions')
  @Roles('admin')
  findRevisions(@Param('id', ParseUUIDPipe) id: string) {
    return this.clinicalEntries.findRevisions(id);
  }

  // Ya no se elimina una consulta cerrada: 409 con el motivo. Un borrador se
  // descarta desde su propia ruta (ClinicalEntryDraftsController).
  @Delete('clinical-entries/:id')
  @Roles('admin')
  @HttpCode(HttpStatus.NO_CONTENT)
  async remove(@Param('id', ParseUUIDPipe) id: string): Promise<void> {
    await this.clinicalEntries.softDelete(id);
  }
}
