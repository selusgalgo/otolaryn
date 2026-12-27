# Verania IA: citas por WhatsApp con IA (n8n + Gemini)

Asistente conversacional que sustituye a los menús de texto del router. Gemini
conversa con el paciente desde n8n; **los datos y las reglas siguen en Mederi**:
profesionales, huecos libres, creación y cancelación de citas.

## Cadena

```
Meta (webhook) → n8n «Mederi · Verania IA (Gemini) · WhatsApp»
  → Normalizar mensaje → Agente Verania (Gemini + memoria por teléfono)
      └─ herramientas → pasarela 172.18.0.1:31093 → backend /integrations/verania-ia/*
  → backend /integrations/verania-ia/responder (envía con el token de la clínica)
```

El texto lo decide Gemini, pero **lo envía Mederi** con el token de WhatsApp de la
clínica guardado cifrado (`whatsapp_tenant_connections`), como el router. n8n no
necesita ninguna credencial de envío de Meta.

## Endpoints (`src/whatsapp-booking/verania-ia.*`)

Todos son `POST`, usan la misma credencial que el router
(`WHATSAPP_ROUTER_TOKEN_SHA256`) y contestan `200`. Los rechazos esperados van
como `{ ok: false, error, mensaje }` para que el modelo los lea.

| Ruta | Para qué |
| --- | --- |
| `profesionales` | Profesionales con cita por WhatsApp, con sus días y turnos |
| `aseguradoras` | Compañías de seguros de la clínica |
| `paciente` | Si el número de WhatsApp ya es paciente (nombre y aseguradora) |
| `huecos` | Huecos libres reales por profesional (o `ANY`), turno, fechas y hora aproximada |
| `citas` | Crea la cita y, si hace falta, el paciente |
| `citas/consultar` | Próximas citas del número que escribe |
| `citas/cancelar` | Cancela una cita de ese número, según las reglas de la clínica |
| `responder` | Envía al paciente la respuesta de Verania con el token de la clínica |
| `escribiendo` | Marca el mensaje como leído y muestra «escribiendo…» mientras Gemini piensa |

La clínica se resuelve por `phoneNumberId` (`iam.whatsapp_connection_tenant`).
Si `WHATSAPP_ROUTER_DEMO_TENANT_ID` está definido, solo se atiende a esa clínica.

## Reglas que no dependen de la IA

- **Confirmación.** `citas` exige que `ultimoMensajePaciente`, el último mensaje
  real del paciente que rellena n8n y no el modelo, sea un «sí» claro. Si no,
  devuelve `FALTA_CONFIRMACION`.
- **Identidad.** El paciente se identifica por el número de WhatsApp desde el que
  escribe, que WhatsApp ya verifica. No se pide fecha de nacimiento.
  - Si ese número ya tiene un paciente con el mismo nombre (sin tildes; basta
    nombre y primer apellido), se usa ese paciente.
  - Si no, se crea uno nuevo (`creation_source = whatsapp`). Si el número ya
    tenía otro paciente, la nota lo marca para que recepción lo revise.
- **Privacidad.** Consultar, buscar y cancelar solo ven los pacientes del número
  que escribe. Nunca se devuelven historia clínica, documento ni fecha de nacimiento.
- **Huecos.** Salen del mismo cálculo que la agenda (`WhatsappBookingService.candidates`),
  que respeta horarios, ausencias, festivos, citas y la duración del tipo de cita.
  Justo antes de crear la cita se vuelve a comprobar que la hora sigue libre;
  si no, se devuelve `HUECO_OCUPADO` con alternativas.
- **Nota de la cita:**
  ```
  Revisión · Motivo: Dolor de oído
  Aseguradora: Adeslas | Tel. contacto: +34611000001
  Pedida por WhatsApp (Verania)
  ```
- **Tipo de visita.** «Primera visita» y «Revisión» se emparejan con los tipos de
  cita de WhatsApp de la clínica que contengan «primera» o «revis» en el nombre.

## Despliegue en el VPS

1. Backend:
   ```bash
   cd <ruta del backend> && git fetch && git checkout <rama o main tras el merge>
   npm ci && npm run build
   systemctl restart mederi-backend.service
   ```
   No hay migraciones nuevas.
2. Pasarela `mederi-whatsapp-demo-router.service` (puerto 31093): añadir las 9
   rutas `/integrations/verania-ia/...` a su lista `PATHS` (ver
   `scripts/whatsapp_demo_gateway.py`) y reiniciarla con
   `systemctl restart mederi-whatsapp-demo-router`.
3. Comprobar desde el VPS, sin token, que la ruta existe:
   ```bash
   curl -s -o /dev/null -w '%{http_code}\n' -X POST http://127.0.0.1:<puerto backend>/integrations/verania-ia/aseguradoras
   ```
   Debe responder `401`; un `404` significa que el backend no se ha actualizado.
4. n8n: desactivar «Mederi · Cita automáticas WhatsApp · Demo» y publicar
   «Mederi · Verania IA (Gemini) · WhatsApp». Meta solo envía los mensajes a un
   webhook a la vez.

## Demo pública

El número 614 23 17 15 (`phone_number_id 464528660086655`) está registrado y
puede contestar a cualquiera que le escriba primero. El flujo de Verania no usa
`WHATSAPP_ROUTER_DEMO_BINDINGS`: atiende a cualquier número en la clínica demo y
guarda como paciente el número real de quien escribe.
Cada visitante que pruebe la demo queda como paciente ficticio en la clínica demo.
Conviene limpiar esos datos de forma periódica.
