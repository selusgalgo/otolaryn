import { IsIn, IsOptional } from 'class-validator';
import { SETUP_STEPS, type SetupStep } from '../setup-assistant.util';

// Un paso revisado y guardado, o cómo se deja el asistente. Lo que no se envía
// no cambia.
export class SetupAssistantDto {
  @IsOptional() @IsIn(SETUP_STEPS) confirmedStep?: SetupStep;
  @IsOptional() @IsIn(['later', 'done']) status?: 'later' | 'done';
}
