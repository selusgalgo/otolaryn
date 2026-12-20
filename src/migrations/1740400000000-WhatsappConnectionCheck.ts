import { MigrationInterface, QueryRunner } from 'typeorm';

// Lo que se ve siempre de la conexión de WhatsApp en Configuración: el número
// que ven los pacientes y cuándo se comprobó por última vez (y, si falló, por
// qué). Comprobar no cambia el estado de la conexión ni deja de recibir
// mensajes: solo lo anota. Columnas nuevas y vacías; no toca filas existentes.
export class WhatsappConnectionCheck1740400000000 implements MigrationInterface {
  name = 'WhatsappConnectionCheck1740400000000';

  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE public.whatsapp_tenant_connections
      ADD COLUMN display_phone_number text CHECK (char_length(display_phone_number) <= 40),
      ADD COLUMN last_checked_at timestamptz,
      ADD COLUMN last_check_error text CHECK (char_length(last_check_error) <= 300)`);
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE public.whatsapp_tenant_connections
      DROP COLUMN last_check_error,
      DROP COLUMN last_checked_at,
      DROP COLUMN display_phone_number`);
  }
}
