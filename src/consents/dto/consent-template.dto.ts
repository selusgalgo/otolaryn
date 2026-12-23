import {
  IsIn,
  IsOptional,
  IsString,
  Matches,
  MaxLength,
} from 'class-validator';
import { spanishMessage } from '../../shared/validation-messages.util';
import { CONSENT_KINDS, type ConsentKind } from '../consent-rules';

export class CreateConsentTemplateDto {
  @IsIn(CONSENT_KINDS, {
    message: spanishMessage('Elige el tipo de documento'),
  })
  kind: ConsentKind;

  @IsString({ message: spanishMessage('Indica el título') })
  @Matches(/\S/, { message: spanishMessage('Indica el título') })
  @MaxLength(120, {
    message: spanishMessage('El título admite como mucho 120 caracteres'),
  })
  title: string;

  @IsString({ message: spanishMessage('Escribe o pega el texto') })
  @Matches(/\S/, { message: spanishMessage('Escribe o pega el texto') })
  @MaxLength(50000, {
    message: spanishMessage('El texto admite como mucho 50.000 caracteres'),
  })
  body: string;
}

// El tipo no se cambia: decide quién puede recogerlo.
export class UpdateConsentTemplateDto {
  @IsOptional()
  @IsString({ message: spanishMessage('Indica el título') })
  @Matches(/\S/, { message: spanishMessage('Indica el título') })
  @MaxLength(120, {
    message: spanishMessage('El título admite como mucho 120 caracteres'),
  })
  title?: string;

  @IsOptional()
  @IsString({ message: spanishMessage('Escribe o pega el texto') })
  @Matches(/\S/, { message: spanishMessage('Escribe o pega el texto') })
  @MaxLength(50000, {
    message: spanishMessage('El texto admite como mucho 50.000 caracteres'),
  })
  body?: string;
}
