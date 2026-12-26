import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsObject,
  ValidateNested,
} from 'class-validator';
import { UpdatePatientDto } from '../../patients/dto/update-patient.dto';
import { PatientAntecedenteItemDto } from './update-patient-antecedentes.dto';

// «Completar primera ficha»: los datos del paciente (también alergias,
// medicación y resumen clínico, que son campos suyos) y todos sus
// antecedentes, personales y familiares, en un solo guardado. Los
// antecedentes son la lista completa: sustituyen a los que hubiera.
export class CompleteFirstRecordDto {
  @IsObject()
  @ValidateNested()
  @Type(() => UpdatePatientDto)
  patient: UpdatePatientDto;

  @IsArray()
  @ArrayMaxSize(200)
  @ValidateNested({ each: true })
  @Type(() => PatientAntecedenteItemDto)
  antecedentes: PatientAntecedenteItemDto[];
}
