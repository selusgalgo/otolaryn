"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { SetupStatusBadge } from "./setup-status-badge";
import { WhatsappBookingForm } from "./whatsapp-booking-form";
import { WhatsappConnectionStatus } from "./whatsapp-connection-status";
import { WhatsappMetaConnect } from "./whatsapp-meta-connect";
import { WhatsappMetaActivate, WhatsappMetaCheck } from "./whatsapp-meta-check";
import type {
  AppointmentType,
  AppUser,
  WhatsappBookingSettings,
  WhatsappConnection,
} from "@/lib/types";
import {
  checkStepStatus,
  connectionStepStatus,
  isConnected,
  rulesStepStatus,
} from "@/lib/whatsapp-setup";

type Action = (
  state: { error?: string; success?: boolean },
  data: FormData,
) => Promise<{ error?: string; success?: boolean }>;

const STEPS = ["Conexión", "Configurar citas", "Comprobar"];

// Tres pasos, cada uno con su estado. Las reglas se pueden preparar antes de
// conectar; comprobar y abrir las reservas, no.
export function WhatsappSetupWizard({
  action,
  settings,
  practitioners,
  connection,
  appointmentTypes,
}: {
  action: Action;
  settings: WhatsappBookingSettings;
  practitioners: AppUser[];
  connection: WhatsappConnection;
  appointmentTypes: AppointmentType[];
}) {
  const statuses = [
    connectionStepStatus(connection),
    rulesStepStatus(settings, appointmentTypes),
    checkStepStatus(connection, settings),
  ];
  // Empieza por lo primero que falta.
  const [step, setStep] = useState(() => {
    const open = statuses.findIndex((status) => status !== "done");
    return open === -1 ? 0 : open;
  });
  return (
    <div className="grid gap-6">
      <WhatsappConnectionStatus connection={connection} />
      <nav aria-label="Pasos de configuración de WhatsApp">
        <ol className="flex flex-wrap gap-x-6 gap-y-2 text-sm">
          {STEPS.map((label, index) => (
            <li key={label} aria-current={index === step ? "step" : undefined}>
              <button
                type="button"
                className={
                  index === step
                    ? "flex items-center gap-2 font-semibold"
                    : "flex items-center gap-2 text-muted-foreground"
                }
                onClick={() => setStep(index)}
              >
                {index + 1}. {label}
                <SetupStatusBadge status={statuses[index]} />
              </button>
            </li>
          ))}
        </ol>
      </nav>
      {step === 0 && (
        <section
          className="grid gap-3"
          aria-labelledby="whatsapp-connect-title"
        >
          <h3 id="whatsapp-connect-title" className="font-medium">
            Conecta el WhatsApp de tu empresa
          </h3>
          {connection.status === "ready" ? (
            <p className="text-sm">La cuenta está conectada y activa.</p>
          ) : connection.status === "pending" ? (
            <WhatsappMetaActivate />
          ) : connection.status === "unavailable" ? (
            <p className="text-sm text-muted-foreground">
              La conexión de WhatsApp todavía no está disponible para esta
              clínica. Habla con Mederi para habilitarla.
            </p>
          ) : (
            <WhatsappMetaConnect />
          )}
          {!isConnected(connection) && (
            <p className="text-sm">
              Puedes preparar las reglas de citas mientras se completa la
              conexión.
            </p>
          )}
          <Button type="button" className="w-fit" onClick={() => setStep(1)}>
            Configurar citas
          </Button>
        </section>
      )}
      <div hidden={step !== 1}>
        <WhatsappBookingForm
          action={action}
          settings={settings}
          practitioners={practitioners}
          canOpen={isConnected(connection)}
        />
        <Button
          type="button"
          variant="outline"
          className="mt-4"
          onClick={() => setStep(2)}
        >
          Continuar a la comprobación
        </Button>
      </div>
      {step === 2 && (
        <section className="grid gap-3" aria-labelledby="whatsapp-check-title">
          <h3 id="whatsapp-check-title" className="font-medium">
            Comprueba la conexión
          </h3>
          <WhatsappMetaCheck connection={connection} />
          <Button
            type="button"
            variant="outline"
            className="w-fit"
            onClick={() => setStep(1)}
          >
            Volver a la configuración
          </Button>
        </section>
      )}
    </div>
  );
}
