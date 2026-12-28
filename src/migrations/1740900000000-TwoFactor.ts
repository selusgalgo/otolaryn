import { MigrationInterface, QueryRunner } from 'typeorm';

// Doble factor voluntario, con un código de una app del móvil (TOTP).
// - user_two_factor: el secreto de cada usuario (cifrado), sus códigos de
//   recuperación sin usar (solo la huella) y el último código aceptado, para
//   que no valga dos veces. Con enabled_at NULL está a medio activar.
// - trusted_devices: los equipos de «Recordar este equipo 30 días».
// - two_factor_events: quién lo activó, desactivó o restableció. La
//   aplicación solo puede añadir y leer.
// Tablas nuevas y vacías: nadie nota nada hasta que lo activa. Van en iam, sin
// RLS, como iam.users: al entrar todavía no hay clínica.
// Revertirla borra las tres tablas: se vuelve a entrar solo con contraseña.
export class TwoFactor1740900000000 implements MigrationInterface {
  name = 'TwoFactor1740900000000';

  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE iam.user_two_factor (
        user_id uuid PRIMARY KEY REFERENCES iam.users(id) ON DELETE CASCADE,
        secret bytea NOT NULL,
        enabled_at timestamptz,
        last_used_step bigint NOT NULL DEFAULT 0,
        recovery_code_hashes text[] NOT NULL DEFAULT '{}',
        created_at timestamptz NOT NULL DEFAULT now()
      )`);
    await queryRunner.query(`
      CREATE TABLE iam.trusted_devices (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        user_id uuid NOT NULL REFERENCES iam.users(id) ON DELETE CASCADE,
        token_hash text NOT NULL UNIQUE,
        token_version integer NOT NULL,
        expires_at timestamptz NOT NULL,
        created_at timestamptz NOT NULL DEFAULT now()
      )`);
    await queryRunner.query(
      `CREATE INDEX trusted_devices_user_idx ON iam.trusted_devices (user_id)`,
    );
    await queryRunner.query(`
      CREATE TABLE iam.two_factor_events (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        tenant_id uuid REFERENCES iam.tenants(id) ON DELETE CASCADE,
        user_id uuid REFERENCES iam.users(id) ON DELETE SET NULL,
        user_name text NOT NULL,
        actor_id uuid REFERENCES iam.users(id) ON DELETE SET NULL,
        actor_name text NOT NULL,
        event text NOT NULL
          CONSTRAINT two_factor_events_event_check CHECK (event IN
            ('enabled', 'disabled', 'reset', 'recovery_code_used', 'recovery_codes_renewed')),
        created_at timestamptz NOT NULL DEFAULT now()
      )`);
    await queryRunner.query(
      `CREATE INDEX two_factor_events_tenant_idx ON iam.two_factor_events (tenant_id, created_at DESC)`,
    );
    await queryRunner.query(
      `GRANT SELECT, INSERT, UPDATE, DELETE ON iam.user_two_factor, iam.trusted_devices TO otolaryn_app`,
    );
    await queryRunner.query(
      `GRANT SELECT, INSERT ON iam.two_factor_events TO otolaryn_app`,
    );
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE iam.two_factor_events`);
    await queryRunner.query(`DROP TABLE iam.trusted_devices`);
    await queryRunner.query(`DROP TABLE iam.user_two_factor`);
  }
}
