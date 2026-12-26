"use client";

import { useActionState, useEffect, useId, useState } from "react";
import { ArchiveBoxIcon, PencilSquareIcon } from "@heroicons/react/24/outline";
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
import { Textarea } from "@/components/ui/textarea";
import {
  archiveConsentTemplateAction,
  saveConsentTemplateAction,
} from "@/lib/actions/consents";
import {
  CONSENT_KIND_HINTS,
  CONSENT_KIND_LABELS,
  CONSENT_KINDS,
  formatConsentDate,
} from "@/lib/consents";
import { keepValuesOnSubmit } from "@/lib/form-submit";
import { useGuardedDialog, useSavedFormGuard } from "@/lib/unsaved-changes";
import type { ConsentKind, ConsentTemplate } from "@/lib/types";
import { ConfirmActionButton } from "./confirm-action-button";

const SELECT_CLASS =
  "h-9 w-full rounded-lg border border-input bg-background px-2 text-sm disabled:opacity-50";

// Los textos que firman los pacientes. Los escribe o pega la clínica: Mederi
// no propone ninguno. Cambiar uno crea una versión nueva; las firmas ya
// recogidas conservan el texto que se firmó.
export function ConsentTemplatesList({
  templates,
}: {
  templates: ConsentTemplate[];
}) {
  const adding = useGuardedDialog();
  const notice = templates.find((t) => t.kind === "informativa");
  const hasNotice = Boolean(notice);

  return (
    <div className="max-w-2xl space-y-4">
      {!hasNotice && (
        <p className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">
          Falta la cláusula informativa de protección de datos. Sin ella la
          clínica no está lista para pasar consulta.
        </p>
      )}
      {templates.length === 0 ? (
        <p className="text-sm text-muted-foreground">
          Todavía no hay ninguno. Escribe o pega aquí los textos de tu clínica y
          se podrán firmar desde la ficha de cada paciente.
        </p>
      ) : (
        <ul className="divide-y">
          {templates.map((template) => (
            <li
              key={template.id}
              className="flex items-center justify-between gap-4 py-3 first:pt-0 last:pb-0"
            >
              <div className="min-w-0">
                <p className="text-sm font-medium break-words hyphens-auto">
                  {template.title}
                </p>
                <p className="text-sm break-words text-muted-foreground">
                  {CONSENT_KIND_LABELS[template.kind]} · Versión{" "}
                  {template.version} · {formatConsentDate(template.updatedAt)}
                </p>
              </div>
              <div className="flex shrink-0 gap-1">
                <EditTemplateButton template={template} />
                <ConfirmActionButton
                  icon={<ArchiveBoxIcon />}
                  accessibleLabel={`Quitar: ${template.title}`}
                  title={`¿Quitar «${template.title}»?`}
                  description="Ya no se podrá firmar. Las firmas que ya tiene se conservan, con su texto y su PDF."
                  confirm="Quitar"
                  done="Texto quitado."
                  destructive
                  onConfirm={() => archiveConsentTemplateAction(template.id)}
                />
              </div>
            </li>
          ))}
        </ul>
      )}
      <Dialog open={adding.open} onOpenChange={adding.onOpenChange}>
        <DialogTrigger asChild>
          <Button variant="outline">Añadir texto</Button>
        </DialogTrigger>
        <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-2xl">
          <DialogHeader>
            <DialogTitle>Nuevo texto para firmar</DialogTitle>
            <DialogDescription>
              Escribe o pega el texto de tu clínica, tal como debe leerlo el
              paciente.
            </DialogDescription>
          </DialogHeader>
          <TemplateForm
            existingNotice={notice}
            onDirtyChange={adding.setDirty}
            onSuccess={() => {
              adding.close();
              toast.success("Texto añadido.");
            }}
          />
        </DialogContent>
      </Dialog>
    </div>
  );
}

function TemplateForm({
  template,
  existingNotice,
  onSuccess,
  onDirtyChange,
}: {
  template?: ConsentTemplate;
  // Al añadir: la cláusula informativa que ya tiene la clínica, si tiene.
  existingNotice?: ConsentTemplate;
  onSuccess: () => void;
  onDirtyChange: (dirty: boolean) => void;
}) {
  const [state, formAction, pending] = useActionState(
    saveConsentTemplateAction.bind(null, template?.id ?? null),
    {},
  );
  const guard = useSavedFormGuard(state.success ? state : null, onDirtyChange);
  // Al añadir, la cláusula informativa si aún no hay; si ya hay, el tipo
  // siguiente.
  const [kind, setKind] = useState<ConsentKind>(
    template?.kind ?? (existingNotice ? "comunicaciones" : "informativa"),
  );
  const duplicateNotice =
    !template && kind === "informativa" ? existingNotice : undefined;
  const id = useId();

  useEffect(() => {
    if (state.success) onSuccess();
    // Solo al llegar una respuesta, no cuando cambia la función.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state]);

  return (
    <form
      {...guard.formProps}
      onSubmit={keepValuesOnSubmit(formAction)}
      className="grid gap-4"
    >
      {template ? (
        <p className="text-sm text-muted-foreground">
          {CONSENT_KIND_LABELS[template.kind]}.{" "}
          {CONSENT_KIND_HINTS[template.kind]}
        </p>
      ) : (
        <div className="space-y-2">
          <Label htmlFor={`${id}-kind`}>Tipo</Label>
          <select
            id={`${id}-kind`}
            name="kind"
            value={kind}
            onChange={(e) => setKind(e.target.value as ConsentKind)}
            disabled={pending}
            aria-describedby={`${id}-kind-hint`}
            className={SELECT_CLASS}
          >
            {CONSENT_KINDS.map((k) => (
              <option key={k} value={k}>
                {CONSENT_KIND_LABELS[k]}
              </option>
            ))}
          </select>
          <p id={`${id}-kind-hint`} className="text-xs text-muted-foreground">
            {CONSENT_KIND_HINTS[kind]}
          </p>
          {/* Una sola cláusula: si cambia, se edita la que hay y queda como
              versión nueva, y la ficha sigue sabiendo qué firmó cada uno. */}
          {duplicateNotice && (
            <p className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">
              La clínica ya tiene una cláusula informativa («
              {duplicateNotice.title}»). Si ha cambiado, mejor edítala: queda
              como versión nueva y las firmas anteriores conservan su texto.
            </p>
          )}
        </div>
      )}
      <div className="space-y-2">
        <Label htmlFor={`${id}-title`}>Título</Label>
        <Input
          id={`${id}-title`}
          name="title"
          defaultValue={template?.title}
          maxLength={120}
          required
          disabled={pending}
          placeholder={
            kind === "procedimiento" ? "Por ejemplo: Amigdalectomía" : undefined
          }
        />
      </div>
      <div className="space-y-2">
        <Label htmlFor={`${id}-body`}>Texto</Label>
        <Textarea
          id={`${id}-body`}
          name="body"
          defaultValue={template?.body}
          maxLength={50000}
          required
          disabled={pending}
          className="max-h-[50dvh] min-h-48 overflow-y-auto"
        />
        {template && (
          <p className="text-xs text-muted-foreground">
            Al guardar un cambio pasa a la versión {template.version + 1}. Las
            firmas ya recogidas conservan el texto que se firmó.
          </p>
        )}
      </div>
      {state.error && (
        <p role="alert" className="text-sm text-destructive">
          {state.error}
        </p>
      )}
      <Button type="submit" disabled={pending} className="w-fit">
        {pending ? "Guardando..." : "Guardar"}
      </Button>
    </form>
  );
}

function EditTemplateButton({ template }: { template: ConsentTemplate }) {
  const dialog = useGuardedDialog();
  return (
    <Dialog open={dialog.open} onOpenChange={dialog.onOpenChange}>
      <DialogTrigger asChild>
        <Button
          variant="ghost"
          size="icon"
          aria-label={`Cambiar: ${template.title}`}
        >
          <PencilSquareIcon />
        </Button>
      </DialogTrigger>
      <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>Cambiar texto</DialogTitle>
          <DialogDescription>Versión {template.version}.</DialogDescription>
        </DialogHeader>
        <TemplateForm
          template={template}
          onDirtyChange={dialog.setDirty}
          onSuccess={() => {
            dialog.close();
            toast.success("Texto guardado.");
          }}
        />
      </DialogContent>
    </Dialog>
  );
}
