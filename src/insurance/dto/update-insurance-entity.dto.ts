import { PartialType } from '@nestjs/mapped-types';
import { IsBoolean, IsOptional } from 'class-validator';
import { CreateInsuranceEntityDto } from './create-insurance-entity.dto';

export class UpdateInsuranceEntityDto extends PartialType(
  CreateInsuranceEntityDto,
) {
  // Una aseguradora en uso no se borra: se desactiva. Ver
  // InsuranceService.remove.
  @IsOptional()
  @IsBoolean()
  active?: boolean;
}
