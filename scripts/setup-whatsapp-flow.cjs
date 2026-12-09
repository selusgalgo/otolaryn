'use strict';
// Creates (or updates) the Mederi booking Flow in Meta and registers the RSA
// public key used to encrypt Flow requests. Run on the VPS with Plesk node:
//   node setup-whatsapp-flow.cjs <flow json> [flow id] [--name="Nombre del Flow"]
// Two Flows exist: the short one (docs/mederi-whatsapp-flows-dinamico.json →
// WHATSAPP_FLOW_ID) and the detailed one (docs/mederi-whatsapp-flows-completo.json →
// WHATSAPP_FLOW_FULL_ID). Both use the same endpoint and key.
// The WABA, phone number and access token are taken from the clinic's "ready"
// WhatsApp connection stored in Mederi (the demo clinic by default, or
// MEDERI_FLOW_TENANT_ID). The token is decrypted in memory and never printed.
// Afterwards set WHATSAPP_FLOW_ID in the backend .env and restart it.
const crypto = require('node:crypto');
const fs = require('node:fs');

const APP = process.env.MEDERI_APP_DIR || '/var/www/vhosts/medericloud.com/app.medericloud.com';
const KEY_FILE = process.env.WHATSAPP_FLOW_PRIVATE_KEY_FILE || '/etc/mederi/whatsapp-flow-private.pem';
const ENDPOINT = process.env.WHATSAPP_FLOW_ENDPOINT || 'https://api.medericloud.com/integrations/whatsapp-flows/endpoint';
const flags = process.argv.slice(2).filter((arg) => arg.startsWith('--'));
const [flowJsonPath, existingFlowId] = process.argv.slice(2).filter((arg) => !arg.startsWith('--'));
const flowName = (flags.find((arg) => arg.startsWith('--name=')) || '').slice(7) || 'Reserva de citas';
if (flowName.length > 200) throw new Error('El nombre del Flow es demasiado largo');
if (!flowJsonPath || /^[A-Za-z0-9]{16}$/.test(flowJsonPath)) throw new Error('Uso: setup-whatsapp-flow.cjs <flow json> [flow id]');
if (existingFlowId && !/^\d{1,30}$/.test(existingFlowId)) throw new Error('El id del Flow debe ser numérico');

const env = {};
for (const file of [`${APP}/.env`, '/etc/mederi/whatsapp-demo-signup.env']) {
  if (!fs.existsSync(file)) continue;
  for (const line of fs.readFileSync(file, 'utf8').split('\n')) {
    const match = /^([A-Z0-9_]+)=(.*)$/.exec(line);
    if (match) env[match[1]] = match[2].replace(/^"|"$/g, '');
  }
}
const tenant = process.env.MEDERI_FLOW_TENANT_ID || env.WHATSAPP_ROUTER_DEMO_TENANT_ID || env.WHATSAPP_ONBOARDING_DEMO_TENANT_ID;
if (!/^[0-9a-f-]{36}$/i.test(tenant || '')) throw new Error('Falta la clínica: define MEDERI_FLOW_TENANT_ID');

async function clinicConnection() {
  const { Client } = require(`${APP}/node_modules/pg`);
  const db = new Client({ host: env.DB_HOST, port: env.DB_PORT, user: env.DB_OWNER_USER, password: env.DB_OWNER_PASSWORD, database: env.DB_NAME });
  await db.connect();
  try {
    await db.query('BEGIN');
    await db.query("select set_config('app.tenant_id',$1,true)", [tenant]);
    const { rows } = await db.query(
      "SELECT waba_id, phone_number_id, encrypted_access_token FROM public.whatsapp_tenant_connections WHERE tenant_id=$1 AND status='ready'",
      [tenant],
    );
    await db.query('COMMIT');
    if (!rows.length) throw new Error('La clínica no tiene una conexión de WhatsApp lista');
    const { WhatsappCredentialCrypto } = require(`${APP}/dist/whatsapp-booking/whatsapp-credential-crypto.js`);
    const token = new WhatsappCredentialCrypto(env.WHATSAPP_CREDENTIAL_KEY).decrypt(tenant, rows[0].encrypted_access_token);
    return { waba: rows[0].waba_id, phone: rows[0].phone_number_id, token };
  } finally {
    await db.end();
  }
}

async function graph(path, token, form) {
  const response = await fetch(`https://graph.facebook.com/v25.0/${path}`, { method: form ? 'POST' : 'GET', headers: { Authorization: `Bearer ${token}` }, body: form });
  const body = await response.json();
  if (!response.ok) throw new Error(`${path} -> ${response.status} ${JSON.stringify(body.error ? { code: body.error.code, msg: body.error.message, detail: body.error.error_user_msg } : body)}`);
  return body;
}

(async () => {
  const { waba, phone, token } = await clinicConnection();
  console.log('Conexión de la clínica leída (WABA', waba + ', número', phone + ')');
  if (!fs.existsSync(KEY_FILE)) {
    const { privateKey } = crypto.generateKeyPairSync('rsa', { modulusLength: 2048, privateKeyEncoding: { type: 'pkcs8', format: 'pem' }, publicKeyEncoding: { type: 'spki', format: 'pem' } });
    fs.writeFileSync(KEY_FILE, privateKey, { mode: 0o640 });
    console.log('Clave RSA creada en', KEY_FILE, '(ajusta propietario/grupo para el backend)');
  }
  const publicPem = crypto.createPublicKey(fs.readFileSync(KEY_FILE, 'utf8')).export({ type: 'spki', format: 'pem' });
  const keyForm = new FormData();
  keyForm.append('business_public_key', publicPem);
  console.log('Clave pública:', JSON.stringify(await graph(`${phone}/whatsapp_business_encryption`, token, keyForm)));

  const json = JSON.parse(fs.readFileSync(flowJsonPath, 'utf8'));
  const file = new Blob([JSON.stringify(json)], { type: 'application/json' });
  let flowId = existingFlowId;
  if (!flowId) {
    const form = new FormData();
    form.append('name', flowName);
    form.append('categories', JSON.stringify(['APPOINTMENT_BOOKING']));
    form.append('endpoint_uri', ENDPOINT);
    form.append('flow_json', JSON.stringify(json));
    const created = await graph(`${waba}/flows`, token, form);
    flowId = created.id;
    console.log('Flow creado:', flowId, '→ pon su id en el .env del backend (WHATSAPP_FLOW_ID o WHATSAPP_FLOW_FULL_ID).', 'validación:', JSON.stringify(created.validation_errors || []));
  } else {
    const form = new FormData();
    form.append('file', file, 'flow.json');
    form.append('name', 'flow.json');
    form.append('asset_type', 'FLOW_JSON');
    const updated = await graph(`${flowId}/assets`, token, form);
    console.log('Flow actualizado:', flowId, 'validación:', JSON.stringify(updated.validation_errors || []));
  }
})().catch((error) => { console.error('ERROR:', error.message); process.exit(1); });
