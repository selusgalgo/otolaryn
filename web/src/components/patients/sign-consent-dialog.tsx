"use client";

import { useId, useRef, useState, useTransition } from "react";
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
import {
  allowsRefusal,
  CONSENT_KIND_LABELS,
  CONSENT_KINDS,
  formatConsentDate,
} from "@/lib/consents";
import { whenDiscardConfirmed } from "@/lib/unsaved-changes";
import type { PatientConsentsView } from "@/lib/types";

type Template = PatientConsentsView["templates"][number];

// El título de la tarjeta de Consentimientos de la ficha: tras guardar una
// firma el foco va ahí, donde aparece la firma nueva.
export const CONSENTS_HEADING_ID = "consentimientos";

const SELECT_CLASS =
  "h-9 w-full rounded-lg border border-input bg-background px-2 text-sm disabled:opacity-50 aria-invalid:border-destructive";
const RADIO_LABEL = "flex min-h-10 cursor-pointer items-center gap-3 text-sm";

type Field =
  | "template"
  | "representativeName"
  | "relation"
  | "signature"
  | "typedName"
  | "confirmed";

// En el orden del formulario: el foco va al primero que falta.
const FIELDS: Field[] = [
  "template",
  "representativeName",
  "relation",
  "signature",
  "typedName",
  "confirmed",
];

// Para el resumen del pie («Faltan la firma y marcar que lo ha leído.»).
const MISSING: Record<Field, string> = {
  template: "el documento",
  representativeName: "el nombre del representante",
  relation: "la relación con el paciente",
  signature: "la firma",
  typedName: "el nombre escrito",
  confirmed: "marcar que lo ha leído",
};

function joinWithY(items: string[]): string {
  return items.length < 2
    ? (items[0] ?? "")
    : `${items.slice(0, -1).join(", ")} y ${items.at(-1)}`;
}

// Recoger una firma en la clínica: quien firma lee el texto en la pantalla y
// firma a mano en el recuadro o, si no puede (o se usa el teclado),
// escribiendo su nombre y marcando que lo ha leído. Se abre con su botón
// (`trigger`) o desde fuera (`open`/`onOpenChange`, p. ej. desde el menú de
// una firma para cambiar la respuesta o volver a firmar).
export function SignConsentDialog({
  patientId,
  patientName,
  templates,
  signed,
  initialTemplateId,
  trigger,
  open: controlledOpen,
  onOpenChange,
}: {
  patientId: string;
  patientName: string;
  templates: Template[];
  // Textos con respuesta vigente (id → fecha de la firma).
  signed?: Map<string, string>;
  initialTemplateId?: string;
  trigger?: React.ReactNode;
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
}) {
  const [ownOpen, setOwnOpen] = useState(false);
  const controlled = controlledOpen !== undefined;
  const open = controlled ? controlledOpen : ownOpen;
  const dirty = useRef(false);
  const saved = useRef(false);

  function setOpen(next: boolean) {
    if (controlled) onOpenChange?.(next);
    else setOwnOpen(next);
  }

  function handleOpenChange(next: boolean) {
    if (next) {
      dirty.current = false;
      saved.current = false;
      setOpen(true);
      return;
    }
    whenDiscardConfirmed(dirty.current, () => {
      dirty.current = false;
      setOpen(false);
    });
  }

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      {trigger && <DialogTrigger asChild>{trigger}</DialogTrigger>}
      <DialogContent
        className="flex max-h-[90dvh] flex-col sm:max-w-2xl"
        onCloseAutoFocus={(event) => {
          // Tras guardar (o si no hay botón al que volver), al título de
          // Consentimientos; si se cancela, al botón que lo abrió.
          const heading = document.getElementById(CONSENTS_HEADING_ID);
          if (heading && (saved.current || !trigger)) {
            event.preventDefault();
            heading.focus();
          }
        }}
      >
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
          signed={signed}
          initialTemplateId={initialTemplateId}
          onDirty={() => {
            dirty.current = true;
          }}
          onSigned={() => {
            saved.current = true;
            dirty.current = false;
            setOpen(false);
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
  signed,
  initialTemplateId,
  onDirty,
  onSigned,
}: {
  patientId: string;
  patientName: string;
  templates: Template[];
  signed?: Map<string, string>;
  initialTemplateId?: string;
  onDirty: () => void;
  onSigned: () => void;
}) {
  const id = useId();
  // En la lista, agrupados por tipo y en el orden de los tipos.
  const groups = CONSENT_KINDS.map((kind) => ({
    kind,
    items: templates.filter((t) => t.kind === kind),
  })).filter((group) => group.items.length > 0);
  const ordered = groups.flatMap((group) => group.items);
  // Por defecto, el primer documento que aún no tiene respuesta.
  const [templateId, setTemplateId] = useState(
    initialTemplateId ??
      ordered.find((t) => !signed?.has(t.id))?.id ??
      ordered[0]?.id ??
      "",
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
  const [errors, setErrors] = useState<Partial<Record<Field, string>>>({});
  const [serverError, setServerError] = useState<string>();
  const [pending, startTransition] = useTransition();

  const template = templates.find((t) => t.id === templateId);
  const refusable = template ? allowsRefusal(template.kind) : false;
  const signerName =
    signerType === "paciente" ? patientName : representativeName.trim();
  const signedAt = template ? signed?.get(template.id) : undefined;

  const fieldId: Record<Field, string> = {
    template: `${id}-template`,
    representativeName: `${id}-rep-name`,
    relation: `${id}-relation`,
    signature: `${id}-signature`,
    typedName: `${id}-typed`,
    confirmed: `${id}-confirmed`,
  };
  const errorId = (field: Field) => `${fieldId[field]}-error`;
  const invalid = (field: Field) =>
    errors[field]
      ? { "aria-invalid": true, "aria-describedby": errorId(field) }
      : {};

  // Cualquier cambio cuenta como cambio sin guardar y quita el aviso de los
  // campos a los que afecta.
  function touched<T>(set: (value: T) => void, clears: Field[] = []) {
    return (value: T) => {
      onDirty();
      setServerError(undefined);
      if (clears.length > 0)
        setErrors((prev) => {
          const next = { ...prev };
          for (const field of clears) delete next[field];
          return next;
        });
      set(value);
    };
  }

  function validate(): Partial<Record<Field, string>> {
    const found: Partial<Record<Field, string>> = {};
    if (!template) found.template = "Elige el documento.";
    if (signerType === "representante" && !representativeName.trim())
      found.representativeName = "Indica el nombre del representante.";
    if (signerType === "representante" && !relation.trim())
      found.relation = "Indica qué relación tiene con el paciente.";
    if (method === "trazo" && !png)
      found.signature = "Falta la firma en el recuadro.";
    if (method === "nombre" && !typedName.trim())
      found.typedName = "Escribe el nombre completo de quien firma.";
    if (!confirmed)
      found.confirmed = "Marca que quien firma ha leído el documento.";
    return found;
  }

  function submit(e: React.FormEvent) {
    e.preventDefault();
    const found = validate();
    setErrors(found);
    setServerError(undefined);
    const first = FIELDS.find((field) => found[field]);
    if (first || !template) {
      if (first) document.getElementById(fieldId[first])?.focus();
      return;
    }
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
        setServerError(result.error);
        return;
      }
      onSigned();
    });
  }

  const missing = FIELDS.filter((field) => errors[field]);

  function fieldError(field: Field) {
    return (
      errors[field] && (
        <p id={errorId(field)} className="text-sm text-destructive">
          {errors[field]}
        </p>
      )
    );
  }

  return (
    <form onSubmit={submit} className="flex min-h-0 flex-1 flex-col" noValidate>
      {/* Lo que se desplaza; la cabecera del diálogo y el pie con «Guardar
          firma» quedan siempre a la vista. */}
      <div className="-mx-5 grid min-h-0 flex-1 gap-5 overflow-y-auto px-5 pt-1 pb-5">
        <div className="space-y-2">
          <Label htmlFor={fieldId.template}>Documento</Label>
          <select
            id={fieldId.template}
            value={templateId}
            onChange={(e) => {
              touched(setTemplateId, ["template"])(e.target.value);
              setAccepted(true);
            }}
            disabled={pending}
            className={SELECT_CLASS}
            {...invalid("template")}
          >
            {groups.map((group) => (
              <optgroup
                key={group.kind}
                label={CONSENT_KIND_LABELS[group.kind]}
              >
                {group.items.map((t) => {
                  const when = signed?.get(t.id);
                  return (
                    <option key={t.id} value={t.id}>
                      {when
                        ? `${t.title} · firmado el ${formatConsentDate(when)}`
                        : t.title}
                    </option>
                  );
                })}
              </optgroup>
            ))}
          </select>
          {fieldError("template")}
          {signedAt && (
            <p className="text-sm text-amber-800">
              Ya lo firmó el {formatConsentDate(signedAt)}. Si firma de nuevo,
              esta firma sustituye a la anterior.
            </p>
          )}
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
              onChange={() =>
                touched(setSignerType, ["representativeName", "relation"])(
                  "paciente",
                )
              }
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
                <Label htmlFor={fieldId.representativeName}>
                  Nombre del representante
                </Label>
                <Input
                  id={fieldId.representativeName}
                  value={representativeName}
                  onChange={(e) =>
                    touched(setRepresentativeName, ["representativeName"])(
                      e.target.value,
                    )
                  }
                  maxLength={160}
                  autoComplete="off"
                  {...invalid("representativeName")}
                />
                {fieldError("representativeName")}
              </div>
              <div className="space-y-2">
                <Label htmlFor={fieldId.relation}>
                  Relación con el paciente
                </Label>
                <Input
                  id={fieldId.relation}
                  value={relation}
                  onChange={(e) =>
                    touched(setRelation, ["relation"])(e.target.value)
                  }
                  maxLength={60}
                  placeholder="Madre, padre, tutor legal…"
                  autoComplete="off"
                  {...invalid("relation")}
                />
                {fieldError("relation")}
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
              onChange={() =>
                touched(setMethod, ["signature", "typedName"])("trazo")
              }
              className="size-4 accent-primary"
            />
            A mano, en la pantalla
          </label>
          <label className={RADIO_LABEL}>
            <input
              type="radio"
              name={`${id}-method`}
              checked={method === "nombre"}
              onChange={() =>
                touched(setMethod, ["signature", "typedName"])("nombre")
              }
              className="size-4 accent-primary"
            />
            Escribiendo su nombre
          </label>
          <div className="space-y-2 pt-2">
            {method === "trazo" ? (
              <>
                <SignaturePad
                  id={fieldId.signature}
                  onChange={touched(setPng, ["signature"])}
                  disabled={pending}
                  invalid={Boolean(errors.signature)}
                  errorId={errors.signature ? errorId("signature") : undefined}
                />
                {fieldError("signature")}
              </>
            ) : (
              <>
                <Label htmlFor={fieldId.typedName}>
                  Nombre completo de quien firma
                </Label>
                <Input
                  id={fieldId.typedName}
                  value={typedName}
                  onChange={(e) =>
                    touched(setTypedName, ["typedName"])(e.target.value)
                  }
                  maxLength={160}
                  autoComplete="off"
                  placeholder={signerName || undefined}
                  aria-invalid={errors.typedName ? true : undefined}
                  aria-describedby={[
                    `${id}-typed-hint`,
                    errors.typedName ? errorId("typedName") : "",
                  ]
                    .filter(Boolean)
                    .join(" ")}
                />
                <p
                  id={`${id}-typed-hint`}
                  className="text-xs text-muted-foreground"
                >
                  Tiene que coincidir con «
                  {signerName || "el nombre de quien firma"}».
                </p>
                {fieldError("typedName")}
              </>
            )}
          </div>
        </fieldset>

        <div className="space-y-1">
          <label className="flex items-start gap-3 text-sm">
            <span className="flex h-lh shrink-0 items-center">
              <input
                id={fieldId.confirmed}
                type="checkbox"
                checked={confirmed}
                onChange={(e) =>
                  touched(setConfirmed, ["confirmed"])(e.target.checked)
                }
                disabled={pending}
                className="size-4 accent-primary"
                {...invalid("confirmed")}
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
          {fieldError("confirmed")}
        </div>
      </div>

      <div className="-mx-5 -mb-5 flex flex-col gap-3 rounded-b-2xl border-t bg-muted/50 px-5 py-4 sm:flex-row sm:items-center sm:justify-between">
        <div role="alert" className="text-sm text-destructive">
          {serverError ??
            (missing.length > 0 &&
              `${missing.length > 1 ? "Faltan" : "Falta"} ${joinWithY(
                missing.map((field) => MISSING[field]),
              )}.`)}
        </div>
        <Button type="submit" disabled={pending} className="w-fit shrink-0">
          {pending ? "Guardando..." : "Guardar firma"}
        </Button>
      </div>
    </form>
  );
}
