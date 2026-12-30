import { MigrationInterface, QueryRunner } from 'typeorm';

// «Sin tratamiento»: quien pasa consulta y no es doctor ni doctora
// (audioprotesistas, logopedas, enfermería…) salía siempre como «Dr.». Se
// guarda como texto vacío y no como NULL: vacío es «elegido, ninguno». No
// cambia el dato de nadie.
//
// down() pone 'Dr.' a quien lo tuviera vacío, que es como salía antes: sin
// eso, la restricción de entonces no se podría volver a crear.
export class UserWithoutHonorific1741000000000 implements MigrationInterface {
  name = 'UserWithoutHonorific1741000000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE iam.users
        DROP CONSTRAINT users_honorific_check,
        ADD CONSTRAINT users_honorific_check
          CHECK (honorific IN ('Dr.', 'Dra.', ''))
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `UPDATE iam.users SET honorific = 'Dr.' WHERE honorific = ''`,
    );
    await queryRunner.query(`
      ALTER TABLE iam.users
        DROP CONSTRAINT users_honorific_check,
        ADD CONSTRAINT users_honorific_check
          CHECK (honorific IN ('Dr.', 'Dra.'))
    `);
  }
}
