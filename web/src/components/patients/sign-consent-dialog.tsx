"use client";

import { useId, useState, useTransition } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { SignaturePad } from "@/components/ui/signature-pad";
import { signConsentAction } from "@/lib/actions/consents";
import { allowsRefusal, CONSENT_KIND_LABELS } from "@/lib/consents";
import { useGuardedDialog } from "@/lib/unsaved-changes";
import type { PatientConsentsView } from "@/lib/types";

type Template = PatientConsentsView["templates"][number];

const SELECT_CLASS =
  "h-9 w-full rounded-lg border border-input bg-background px-2 text-sm disabled:opacity-50";
const RADIO_LABEL = "flex min-h-10 cursor-pointer items-center gap-3 text-sm";

// Recoger una firma en la clínica: quien firma lee el texto en la pantalla y
// firma a mano en el recuadro o, si no puede (o se usa el teclado),
// escribiendo su nombre y marcando que lo ha leído.
export function SignConsentDialog({
  patientId,
  patientName,
  templates,
  initialTemplateId,
  trigger,
}: {
  patientId: string;
  patientName: string;
  templates: Template[];
  initialTemplateId?: string;
  trigger: React.ReactNode;
}) {
  const dialog = useGuardedDialog();
  return (
    <Dialog open={dialog.open} onOpenChange={dialog.onOpenChange}>
      <DialogTrigger asChild>{trigger}</DialogTrigger>
      <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>Recoger firma</DialogTitle>
          <DialogDescription>
            De {patientName}. Se guarda el texto firmado, quién firma, cómo,
            cuándo y quién lo recoge.
          </DialogDescription>
        </DialogHeader>
        <SignConsentForm
          patientId={patientId}
          patientName={patientName}
          templates={templates}
          initialTemplateId={initialTemplateId}
          onDirty={() => dialog.setDirty(true)}
          onSigned={() => {
            dialog.close();
            toast.success("Firma guardada.");
          }}
        />
      </DialogContent>
    </Dialog>
  );
}

export function SignConsentForm({
  patientId,
  patientName,
  templates,
  initialTemplateId,
  onDirty,
  onSigned,
}: {
  patientId: string;
  patientName: string;
  templates: Template[];
  initialTemplateId?: string;
  onDirty: () => void;
  onSigned: () => void;
}) {
  const id = useId();
  const [templateId, setTemplateId] = useState(
    initialTemplateId ?? templates[0]?.id ?? "",
  );
  const [accepted, setAccepted] = useState(true);
  const [signerType, setSignerType] = useState<"paciente" | "representante">(
    "paciente",
  );
  const [representativeName, setRepresentativeName] = useState("");
  const [relation, setRelation] = useState("");
  const [method, setMethod] = useState<"trazo" | "nombre">("trazo");
  const [png, setPng] = useState<string | null>(null);
  const [typedName, setTypedName] = useState("");
  const [confirmed, setConfirmed] = useState(false);
  const [error, setError] = useState<string>();
  const [pending, startTransition] = useTransition();

  const template = templates.find((t) => t.id === templateId);
  const refusable = template ? allowsRefusal(template.kind) : false;
  const signerName =
    signerType === "paciente" ? patientName : representativeName.trim();

  function touched<T>(set: (value: T) => void) {
    return (value: T) => {
      onDirty();
      setError(undefined);
      set(value);
    };
  }

  function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!template) return setError("Elige el documento.");
    if (signerType === "representante" && !representativeName.trim())
      return setError("Indica el nombre del representante.");
    if (signerType === "representante" && !relation.trim())
      return setError("Indica qué relación tiene con el paciente.");
    if (method === "trazo" && !png)
      return setError("Falta la firma en el recuadro.");
    if (method === "nombre" && !typedName.trim())
      return setError("Escribe el nombre completo de quien firma.");
    if (!confirmed)
      return setError("Marca que quien firma ha leído el documento.");
    startTransition(async () => {
      const result = await signConsentAction(patientId, {
        templateId: template.id,
        templateVersion: template.version,
        accepted: refusable ? accepted : true,
        signerType,
        signerName,
        ...(signerType === "representante" && {
          representativeRelation: relation.trim(),
        }),
        signatureMethod: method,
        ...(method === "trazo"
          ? { signaturePng: png ?? undefined }
          : { typedName: typedName.trim() }),
        confirmed,
      });
      if (result.error) {
        setError(result.error);
        return;
      }
      onSigned();
    });
  }

  return (
    <form onSubmit={submit} className="grid gap-5" noValidate>
      <div className="space-y-2">
        <Label htmlFor={`${id}-template`}>Documento</Label>
        <select
          id={`${id}-template`}
          value={templateId}
          onChange={(e) => {
            touched(setTemplateId)(e.target.value);
            setAccepted(true);
          }}
          disabled={pending}
          className={SELECT_CLASS}
        >
          {templates.map((t) => (
            <option key={t.id} value={t.id}>
              {t.kind === "informativa"
                ? t.title
                : `${CONSENT_KIND_LABELS[t.kind]}: ${t.title}`}
            </option>
          ))}
        </select>
      </div>

      {template && (
        <div className="space-y-1">
          <div
            key={template.id}
            role="region"
            aria-label={`Texto de «${template.title}»`}
            tabIndex={0}
            className="max-h-64 overflow-y-auto rounded-lg border bg-muted/30 p-3 text-sm whitespace-pre-wrap focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none"
          >
            {template.body}
          </div>
          <p className="text-xs text-muted-foreground">
            {CONSENT_KIND_LABELS[template.kind]} · Versión {template.version}.
            Quien firma tiene que leerlo entero.
          </p>
        </div>
      )}

      {refusable && (
        <fieldset disabled={pending} className="space-y-1">
          <legend className="text-sm font-medium">Respuesta</legend>
          <label className={RADIO_LABEL}>
            <input
              type="radio"
              name={`${id}-accepted`}
              checked={accepted}
              onChange={() => touched(setAccepted)(true)}
              className="size-4 accent-primary"
            />
            Acepta
          </label>
          <label className={RADIO_LABEL}>
            <input
              type="radio"
              name={`${id}-accepted`}
              checked={!accepted}
              onChange={() => touched(setAccepted)(false)}
              className="size-4 accent-primary"
            />
            No acepta
          </label>
        </fieldset>
      )}

      <fieldset disabled={pending} className="space-y-1">
        <legend className="text-sm font-medium">Quién firma</legend>
        <label className={RADIO_LABEL}>
          <input
            type="radio"
            name={`${id}-signer`}
            checked={signerType === "paciente"}
            onChange={() => touched(setSignerType)("paciente")}
            className="size-4 accent-primary"
          />
          El paciente ({patientName})
        </label>
        <label className={RADIO_LABEL}>
          <input
            type="radio"
            name={`${id}-signer`}
            checked={signerType === "representante"}
            onChange={() => touched(setSignerType)("representante")}
            className="size-4 accent-primary"
          />
          Su representante (por ejemplo, si es menor)
        </label>
        {signerType === "representante" && (
          <div className="grid gap-3 pt-2 sm:grid-cols-2">
            <div className="space-y-2">
              <Label htmlFor={`${id}-rep-name`}>Nombre del representante</Label>
              <Input
                id={`${id}-rep-name`}
                value={representativeName}
                onChange={(e) => touched(setRepresentativeName)(e.target.value)}
                maxLength={160}
                autoComplete="off"
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor={`${id}-relation`}>Relación con el paciente</Label>
              <Input
                id={`${id}-relation`}
                value={relation}
                onChange={(e) => touched(setRelation)(e.target.value)}
                maxLength={60}
                placeholder="Madre, padre, tutor legal…"
                autoComplete="off"
              />
            </div>
          </div>
        )}
      </fieldset>

      <fieldset disabled={pending} className="space-y-1">
        <legend className="text-sm font-medium">Cómo firma</legend>
        <label className={RADIO_LABEL}>
          <input
            type="radio"
            name={`${id}-method`}
            checked={method === "trazo"}
            onChange={() => touched(setMethod)("trazo")}
            className="size-4 accent-primary"
          />
          A mano, en la pantalla
        </label>
        <label className={RADIO_LABEL}>
          <input
            type="radio"
            name={`${id}-method`}
            checked={method === "nombre"}
            onChange={() => touched(setMethod)("nombre")}
            className="size-4 accent-primary"
          />
          Escribiendo su nombre
        </label>
        <div className="pt-2">
          {method === "trazo" ? (
            <SignaturePad onChange={touched(setPng)} disabled={pending} />
          ) : (
            <div className="space-y-2">
              <Label htmlFor={`${id}-typed`}>
                Nombre completo de quien firma
              </Label>
              <Input
                id={`${id}-typed`}
                value={typedName}
                onChange={(e) => touched(setTypedName)(e.target.value)}
                maxLength={160}
                autoComplete="off"
                placeholder={signerName || undefined}
                aria-describedby={`${id}-typed-hint`}
              />
              <p
                id={`${id}-typed-hint`}
                className="text-xs text-muted-foreground"
              >
                Tiene que coincidir con «
                {signerName || "el nombre de quien firma"}».
              </p>
            </div>
          )}
        </div>
      </fieldset>

      <label className="flex items-start gap-3 text-sm">
        <span className="flex h-lh shrink-0 items-center">
          <input
            type="checkbox"
            checked={confirmed}
            onChange={(e) => touched(setConfirmed)(e.target.checked)}
            disabled={pending}
            className="size-4 accent-primary"
          />
        </span>
        <span>
          {signerName || "Quien firma"} ha leído el documento
          {refusable
            ? accepted
              ? " y lo acepta."
              : " y no lo acepta."
            : template?.kind === "informativa"
              ? " y lo ha recibido."
              : " y da su consentimiento."}
        </span>
      </label>

      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
      <Button type="submit" disabled={pending} className="w-fit">
        {pending ? "Guardando..." : "Guardar firma"}
      </Button>
    </form>
  );
}
