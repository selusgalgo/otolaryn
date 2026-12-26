import { IsUUID } from 'class-validator';

export class MergeInsuranceEntityDto {
  // La aseguradora que se conserva; la de la URL es la que desaparece.
  @IsUUID()
  targetId: string;
}
