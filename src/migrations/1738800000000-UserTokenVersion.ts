import { MigrationInterface, QueryRunner } from 'typeorm';

// Versión de credenciales por usuario. Va dentro del JWT y JwtStrategy la
// compara con la fila en cada petición: cambiar o restablecer la contraseña,
// o cerrar sesión, la incrementa y deja sin valor todos los tokens emitidos
// antes (si no, un token robado seguía renovándose hasta el techo de sesión).
// Default 0, así que los tokens ya emitidos (sin el campo, que cuenta como 0)
// siguen valiendo hasta el primer cambio.
export class UserTokenVersion1738800000000 implements MigrationInterface {
  name = 'UserTokenVersion1738800000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE iam.users ADD COLUMN token_version integer NOT NULL DEFAULT 0`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE iam.users DROP COLUMN token_version`);
  }
}
