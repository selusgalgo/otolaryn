"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import {
  activateWhatsappConnection,
  checkWhatsappConnection,
} from "@/lib/actions/settings";
import type { WhatsappConnection } from "@/lib/types";
import { isConnected } from "@/lib/whatsapp-setup";

type Message = { text: string; error?: boolean };

function Result({ message }: { message?: Message }) {
  if (!message) return null;
  return (
    <p
      role={message.error ? "alert" : "status"}
      className={
        message.error ? "text-sm text-destructive" : "text-sm text-success"
      }
    >
      {message.text}
    </p>
  );
}

// Una cuenta ya vinculada empieza a recibir los mensajes de los pacientes.
export function WhatsappMetaActivate() {
  const [working, setWorking] = useState(false);
  const [message, setMessage] = useState<Message>();
  const activate = async () => {
    setWorking(true);
    setMessage(undefined);
    try {
      const result = await activateWhatsappConnection();
      setMessage(
        result.error
          ? { text: result.error, error: true }
          : {
              text: "Conexión activa: ya llegan los mensajes de los pacientes.",
            },
      );
    } catch {
      setMessage({
        text: "No se ha podido activar. Vuelve a intentarlo.",
        error: true,
      });
    } finally {
      setWorking(false);
    }
  };
  return (
    <div className="grid gap-3">
      <p className="text-sm text-muted-foreground">
        La cuenta está vinculada. Al activarla, Meta empieza a enviar a Mederi
        los mensajes que los pacientes escriben a ese número.
      </p>
      <Button
        type="button"
        className="w-fit"
        disabled={working}
        onClick={activate}
      >
        {working ? "Activando..." : "Activar la conexión"}
      </Button>
      <Result message={message} />
    </div>
  );
}

// Comprueba, sin cambiar nada, que la cuenta activa sigue recibiendo
// mensajes. Antes de conectarla no hay nada que comprobar.
export function WhatsappMetaCheck({
  connection,
}: {
  connection: WhatsappConnection;
}) {
  const [working, setWorking] = useState(false);
  const [message, setMessage] = useState<Message>();
  if (!isConnected(connection))
    return (
      <p className="text-sm text-muted-foreground">
        Se puede comprobar cuando la cuenta esté conectada y activa, en el paso
        «Conexión».
      </p>
    );
  const check = async () => {
    setWorking(true);
    setMessage(undefined);
    try {
      const result = await checkWhatsappConnection();
      const problem = result.error ?? result.connection?.lastCheckError;
      setMessage(
        problem
          ? { text: problem, error: true }
          : {
              text: "Todo en orden: la cuenta está activa y recibe los mensajes.",
            },
      );
    } catch {
      setMessage({
        text: "No se ha podido comprobar. Vuelve a intentarlo.",
        error: true,
      });
    } finally {
      setWorking(false);
    }
  };
  return (
    <div className="grid gap-3">
      <p className="text-sm text-muted-foreground">
        Comprueba con Meta que la cuenta sigue activa. Después, escribe «Hola»
        desde otro móvil al número de la clínica para ver la conversación.
      </p>
      <Button
        type="button"
        variant="outline"
        className="w-fit"
        disabled={working}
        onClick={check}
      >
        {working ? "Comprobando..." : "Comprobar ahora"}
      </Button>
      <Result message={message} />
    </div>
  );
}
