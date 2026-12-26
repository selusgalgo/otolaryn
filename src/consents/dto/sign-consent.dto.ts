import {
  IsBoolean,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  MaxLength,
  Min,
} from 'class-validator';
import { spanishMessage } from '../../shared/validation-messages.util';
import {
  MAX_SIGNATURE_PNG_LENGTH,
  SIGNATURE_METHODS,
  SIGNER_TYPES,
  type SignatureMethod,
  type SignerType,
} from '../consent-rules';

export class SignConsentDto {
  @IsUUID('4', { message: spanishMessage('Elige el documento') })
  templateId: string;

  // La versión que se enseñó al paciente: si el texto cambia mientras tanto,
  // no se firma uno distinto del leído.
  @IsInt()
  @Min(1)
  templateVersion: number;

  // false solo en comunicaciones e imagen («No acepta»).
  @IsBoolean()
  accepted: boolean;

  @IsIn(SIGNER_TYPES, { message: spanishMessage('Indica quién firma') })
  signerType: SignerType;

  @IsString({ message: spanishMessage('Indica el nombre de quien firma') })
  @Matches(/\S/, { message: spanishMessage('Indica el nombre de quien firma') })
  @MaxLength(160)
  signerName: string;

  // Madre, padre, tutor legal…; obligatorio si firma un representante.
  @IsOptional()
  @IsString()
  @MaxLength(60)
  representativeRelation?: string;

  @IsIn(SIGNATURE_METHODS, { message: spanishMessage('Elige cómo se firma') })
  signatureMethod: SignatureMethod;

  @IsOptional()
  @IsString()
  @MaxLength(MAX_SIGNATURE_PNG_LENGTH)
  signaturePng?: string;

  @IsOptional()
  @IsString()
  @MaxLength(160)
  typedName?: string;

  // Quien firma declara haber leído el documento.
  @IsBoolean()
  confirmed: boolean;
}
