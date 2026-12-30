"use client";

import { useActionState, useEffect, useId, useState } from "react";
import { ArchiveBoxIcon, PencilIcon } from "@heroicons/react/24/outline";
import { toast } from "sonner";
import { AddButton } from "@/components/ui/add-button";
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
import { NativeSelect } from "@/components/ui/native-select";
import { RowActions } from "@/components/ui/row-actions";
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
import { SettingsList, SettingsListRow } from "./settings-list";
import { Notice } from "@/components/ui/notice";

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
        <Notice tone="warning">
          <p>
            Falta la cláusula informativa de protección de datos. Sin ella la
            clínica no está lista para pasar consulta.
          </p>
        </Notice>
      )}
      {templates.length === 0 ? (
        <p className="text-sm text-muted-foreground">
          Todavía no hay ninguno. Escribe o pega aquí los textos de tu clínica y
          se podrán firmar desde la ficha de cada paciente.
        </p>
      ) : (
        <SettingsList>
          {templates.map((template) => (
            <SettingsListRow
              key={template.id}
              title={template.title}
              detail={
                <>
                  {CONSENT_KIND_LABELS[template.kind]} · Versión{" "}
                  {template.version} · {formatConsentDate(template.updatedAt)}
                </>
              }
              actions={<TemplateActions template={template} />}
            />
          ))}
        </SettingsList>
      )}
      <Dialog open={adding.open} onOpenChange={adding.onOpenChange}>
        <DialogTrigger asChild>
          <AddButton>Añadir texto</AddButton>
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
          <NativeSelect
            id={`${id}-kind`}
            name="kind"
            value={kind}
            onChange={(e) => setKind(e.target.value as ConsentKind)}
            disabled={pending}
            aria-describedby={`${id}-kind-hint`}
          >
            {CONSENT_KINDS.map((k) => (
              <option key={k} value={k}>
                {CONSENT_KIND_LABELS[k]}
              </option>
            ))}
          </NativeSelect>
          <p id={`${id}-kind-hint`} className="text-xs text-muted-foreground">
            {CONSENT_KIND_HINTS[kind]}
          </p>
          {/* Una sola cláusula: si cambia, se edita la que hay y queda como
              versión nueva, y la ficha sigue sabiendo qué firmó cada uno. */}
          {duplicateNotice && (
            <Notice tone="warning">
              <p>
                La clínica ya tiene una cláusula informativa («
                {duplicateNotice.title}»). Si ha cambiado, mejor edítala: queda
                como versión nueva y las firmas anteriores conservan su texto.
              </p>
            </Notice>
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

function TemplateActions({ template }: { template: ConsentTemplate }) {
  const editing = useGuardedDialog();
  const [archiving, setArchiving] = useState(false);
  return (
    <>
      <RowActions
        overflowLabel={`Más acciones: ${template.title}`}
        actions={[
          {
            id: "edit",
            label: `Editar: ${template.title}`,
            visibleLabel: "Editar",
            icon: <PencilIcon />,
            onSelect: () => editing.onOpenChange(true),
          },
          {
            id: "archive",
            label: `Quitar: ${template.title}`,
            menuLabel: "Quitar",
            icon: <ArchiveBoxIcon />,
            onSelect: () => setArchiving(true),
            destructive: true,
            overflowOnly: true,
          },
        ]}
      />
      <Dialog open={editing.open} onOpenChange={editing.onOpenChange}>
        <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-2xl">
          <DialogHeader>
            <DialogTitle>Editar texto</DialogTitle>
            <DialogDescription>Versión {template.version}.</DialogDescription>
          </DialogHeader>
          <TemplateForm
            template={template}
            onDirtyChange={editing.setDirty}
            onSuccess={() => {
              editing.close();
              toast.success("Texto guardado.");
            }}
          />
        </DialogContent>
      </Dialog>
      <ConfirmActionButton
        open={archiving}
        onOpenChange={setArchiving}
        title={`¿Quitar «${template.title}»?`}
        description="Ya no se podrá firmar. Las firmas que ya tiene se conservan, con su texto y su PDF."
        confirm="Quitar"
        done="Texto quitado."
        destructive
        onConfirm={() => archiveConsentTemplateAction(template.id)}
      />
    </>
  );
}
