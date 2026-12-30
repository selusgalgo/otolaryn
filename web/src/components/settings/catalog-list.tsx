"use client";

import { useEffect, useId, useState, useTransition } from "react";
import {
  ArrowDownIcon,
  ArrowUpIcon,
  ArrowsPointingInIcon,
  CheckCircleIcon,
  NoSymbolIcon,
  PencilIcon,
  TrashIcon,
} from "@heroicons/react/24/outline";
import { toast } from "sonner";
import { AddButton } from "@/components/ui/add-button";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { NativeSelect } from "@/components/ui/native-select";
import { RowActions } from "@/components/ui/row-actions";
import { ConfirmActionButton } from "@/components/settings/confirm-action-button";
import {
  SettingsList,
  SettingsListRow,
} from "@/components/settings/settings-list";
import {
  useFormDirtyState,
  useGuardedDialog,
  useUnsavedChangesWarning,
} from "@/lib/unsaved-changes";

export interface CatalogItem {
  id: string;
  name: string;
  active: boolean;
  // En cuántas fichas (o consultas) está. Con alguna, no se elimina: se
  // desactiva y sigue en ellas.
  inUse: number;
}

type Result = { error?: string };

export interface CatalogTexts {
  // «antecedente», «aseguradora»: para «Añadir …», «Nuevo …»…
  noun: string;
  feminine: boolean;
  empty: string;
  // «En 3 pacientes», «En 3 fichas o consultas».
  usage: (count: number) => string;
  // Qué pasa al desactivarlo.
  deactivateEffect: string;
}

// Antecedentes y aseguradoras en Configuración, con el criterio de toda la
// página: nada se guarda solo. Se añade y se cambia en un diálogo con
// «Guardar», que pregunta antes de cerrarse con cambios; desactivar,
// eliminar y unificar piden confirmación. Los nombres se ven enteros.
export function CatalogList({
  items,
  texts,
  maxLength,
  onSave,
  onSetActive,
  onRemove,
  onMove,
  onMerge,
}: {
  items: CatalogItem[];
  texts: CatalogTexts;
  maxLength: number;
  onSave: (id: string | null, name: string) => Promise<Result>;
  onSetActive: (id: string, active: boolean) => Promise<Result>;
  onRemove: (id: string) => Promise<Result>;
  // Solo los antecedentes tienen orden.
  onMove?: (index: number, direction: -1 | 1) => Promise<Result>;
  // Solo las aseguradoras se unifican.
  onMerge?: (id: string, targetId: string) => Promise<Result>;
}) {
  const [moving, startMoving] = useTransition();
  const ending = texts.feminine ? "a" : "o";

  function move(index: number, direction: -1 | 1) {
    startMoving(async () => {
      const result = await onMove!(index, direction);
      if (result.error) toast.error(result.error);
    });
  }

  return (
    <div className="space-y-4">
      {items.length === 0 ? (
        <p className="text-sm text-muted-foreground">{texts.empty}</p>
      ) : (
        <SettingsList>
          {items.map((item, index) => (
            <SettingsListRow
              key={item.id}
              title={item.name}
              muted={!item.active}
              detail={
                <>
                  {!item.active && `Desactivad${ending} · `}
                  {item.inUse > 0 ? texts.usage(item.inUse) : "Sin usar"}
                </>
              }
              lead={
                onMove && (
                  <div className="-ml-2 flex shrink-0 flex-col">
                    <button
                      type="button"
                      onClick={() => move(index, -1)}
                      disabled={index === 0 || moving}
                      aria-label={`Subir: ${item.name}`}
                      className="rounded p-1 text-muted-foreground hover:bg-muted disabled:opacity-30"
                    >
                      <ArrowUpIcon className="size-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => move(index, 1)}
                      disabled={index === items.length - 1 || moving}
                      aria-label={`Bajar: ${item.name}`}
                      className="rounded p-1 text-muted-foreground hover:bg-muted disabled:opacity-30"
                    >
                      <ArrowDownIcon className="size-4" />
                    </button>
                  </div>
                )
              }
              actions={
                <ItemActions
                  item={item}
                  others={items.filter((other) => other.id !== item.id)}
                  texts={texts}
                  maxLength={maxLength}
                  onSave={onSave}
                  onSetActive={onSetActive}
                  onRemove={onRemove}
                  onMerge={onMerge}
                />
              }
            />
          ))}
        </SettingsList>
      )}
      <AddItem texts={texts} maxLength={maxLength} onSave={onSave} />
      <p className="text-xs text-muted-foreground">
        Si {texts.feminine ? "una" : "un"} {texts.noun} ya está en alguna ficha
        no se puede eliminar: se desactiva y sigue en esas fichas.
      </p>
    </div>
  );
}

function AddItem(props: {
  texts: CatalogTexts;
  maxLength: number;
  onSave: (id: string | null, name: string) => Promise<Result>;
}) {
  const dialog = useGuardedDialog();
  return (
    <>
      <AddButton
        aria-haspopup="dialog"
        onClick={() => dialog.onOpenChange(true)}
      >
        Añadir {props.texts.noun}
      </AddButton>
      <NameDialog dialog={dialog} {...props} />
    </>
  );
}

// Lo que se puede hacer con uno: «Editar» a la vista y lo demás en el menú.
function ItemActions({
  item,
  others,
  texts,
  maxLength,
  onSave,
  onSetActive,
  onRemove,
  onMerge,
}: {
  item: CatalogItem;
  others: CatalogItem[];
  texts: CatalogTexts;
  maxLength: number;
  onSave: (id: string | null, name: string) => Promise<Result>;
  onSetActive: (id: string, active: boolean) => Promise<Result>;
  onRemove: (id: string) => Promise<Result>;
  onMerge?: (id: string, targetId: string) => Promise<Result>;
}) {
  const editing = useGuardedDialog();
  const [open, setOpen] = useState<"deactivate" | "merge" | "delete" | null>(
    null,
  );
  const [activating, startActivating] = useTransition();
  const ending = texts.feminine ? "a" : "o";
  const openChange = (which: NonNullable<typeof open>) => (next: boolean) =>
    setOpen(next ? which : null);
  const canMerge = !!onMerge && others.length > 0;

  function activate() {
    startActivating(async () => {
      const result = await onSetActive(item.id, true);
      if (result.error) toast.error(result.error);
      else toast.success(`«${item.name}» se vuelve a ofrecer.`);
    });
  }

  return (
    <>
      <RowActions
        overflowLabel={`Más acciones: ${item.name}`}
        actions={[
          {
            id: "edit",
            label: `Editar: ${item.name}`,
            visibleLabel: "Editar",
            icon: <PencilIcon />,
            onSelect: () => editing.onOpenChange(true),
          },
          item.active
            ? {
                id: "deactivate",
                label: `Desactivar: ${item.name}`,
                menuLabel: "Desactivar",
                icon: <NoSymbolIcon />,
                onSelect: () => setOpen("deactivate"),
                overflowOnly: true,
              }
            : {
                id: "activate",
                label: `Activar: ${item.name}`,
                menuLabel: "Activar",
                icon: <CheckCircleIcon />,
                onSelect: activate,
                disabled: activating,
                overflowOnly: true,
              },
          ...(canMerge
            ? [
                {
                  id: "merge",
                  label: `Unificar: ${item.name}`,
                  menuLabel: "Unificar con otra",
                  icon: <ArrowsPointingInIcon />,
                  onSelect: () => setOpen("merge"),
                  overflowOnly: true,
                },
              ]
            : []),
          // En uso no se elimina: se desactiva.
          ...(item.inUse === 0
            ? [
                {
                  id: "delete",
                  label: `Eliminar: ${item.name}`,
                  menuLabel: "Eliminar",
                  icon: <TrashIcon />,
                  onSelect: () => setOpen("delete"),
                  destructive: true,
                  overflowOnly: true,
                },
              ]
            : []),
        ]}
      />
      <NameDialog
        dialog={editing}
        item={item}
        texts={texts}
        maxLength={maxLength}
        onSave={onSave}
      />
      <ConfirmActionButton
        open={open === "deactivate"}
        onOpenChange={openChange("deactivate")}
        title={`¿Desactivar «${item.name}»?`}
        description={texts.deactivateEffect}
        confirm="Desactivar"
        done={`«${item.name}» desactivad${ending}.`}
        onConfirm={() => onSetActive(item.id, false)}
      />
      <ConfirmActionButton
        open={open === "delete"}
        onOpenChange={openChange("delete")}
        title={`¿Eliminar «${item.name}»?`}
        description="No está en ninguna ficha. Se borra del todo y no se puede deshacer."
        confirm="Eliminar"
        done={`«${item.name}» eliminad${ending}.`}
        destructive
        onConfirm={() => onRemove(item.id)}
      />
      {onMerge && (
        <MergeDialog
          open={open === "merge"}
          onOpenChange={openChange("merge")}
          item={item}
          others={others}
          texts={texts}
          onMerge={onMerge}
        />
      )}
    </>
  );
}

// Añadir (sin item) o cambiar el nombre.
function NameDialog({
  dialog,
  item,
  texts,
  maxLength,
  onSave,
}: {
  dialog: ReturnType<typeof useGuardedDialog>;
  item?: CatalogItem;
  texts: CatalogTexts;
  maxLength: number;
  onSave: (id: string | null, name: string) => Promise<Result>;
}) {
  const ending = texts.feminine ? "a" : "o";

  return (
    <Dialog open={dialog.open} onOpenChange={dialog.onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>
            {item ? `Editar ${texts.noun}` : `Nuev${ending} ${texts.noun}`}
          </DialogTitle>
          <DialogDescription>
            {item && item.inUse > 0
              ? `El nombre nuevo se verá también en las fichas que ya l${ending} tienen.`
              : `Se podrá elegir en las fichas de los pacientes.`}
          </DialogDescription>
        </DialogHeader>
        <NameForm
          initialName={item?.name ?? ""}
          maxLength={maxLength}
          onDirtyChange={dialog.setDirty}
          onSubmit={(name) => onSave(item?.id ?? null, name)}
          onDone={() => {
            dialog.close();
            toast.success(item ? "Guardado." : `Añadid${ending}.`);
          }}
        />
      </DialogContent>
    </Dialog>
  );
}

function NameForm({
  initialName,
  maxLength,
  onDirtyChange,
  onSubmit,
  onDone,
}: {
  initialName: string;
  maxLength: number;
  onDirtyChange: (dirty: boolean) => void;
  onSubmit: (name: string) => Promise<Result>;
  onDone: () => void;
}) {
  const id = useId();
  const dirty = useFormDirtyState(onDirtyChange);
  useUnsavedChangesWarning(dirty.isDirty);
  const [error, setError] = useState<string>();
  const [pending, startTransition] = useTransition();

  function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const name = String(
      new FormData(event.currentTarget).get("name") ?? "",
    ).trim();
    if (!name) {
      setError("Escribe un nombre.");
      return;
    }
    setError(undefined);
    startTransition(async () => {
      const result = await onSubmit(name);
      if (result.error) {
        setError(result.error);
        return;
      }
      dirty.captureBaseline();
      onDone();
    });
  }

  return (
    <form
      ref={dirty.formRef}
      onSubmit={submit}
      onInputCapture={dirty.onInputCapture}
      onChangeCapture={dirty.onChangeCapture}
      onClickCapture={dirty.onClickCapture}
      className="grid gap-4"
    >
      <div className="space-y-2">
        <Label htmlFor={`${id}-name`}>Nombre</Label>
        <Input
          id={`${id}-name`}
          name="name"
          defaultValue={initialName}
          maxLength={maxLength}
          required
          disabled={pending}
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? `${id}-error` : undefined}
        />
      </div>
      {error && (
        <p id={`${id}-error`} role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
      <Button type="submit" disabled={pending} className="w-fit">
        {pending ? "Guardando..." : "Guardar"}
      </Button>
    </form>
  );
}

// Para las variantes que dejan las importaciones (SANYTAS/SANITAS): sus
// fichas y consultas pasan a la elegida y esta desaparece.
function MergeDialog({
  open,
  onOpenChange: setOpen,
  item,
  others,
  texts,
  onMerge,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  item: CatalogItem;
  others: CatalogItem[];
  texts: CatalogTexts;
  onMerge: (id: string, targetId: string) => Promise<Result>;
}) {
  const id = useId();
  const [targetId, setTargetId] = useState("");
  const [error, setError] = useState<string>();
  const [pending, startTransition] = useTransition();
  const target = others.find((other) => other.id === targetId);

  useEffect(() => {
    if (!open) {
      setTargetId("");
      setError(undefined);
    }
  }, [open]);

  function merge() {
    if (!target) {
      setError(`Elige qué ${texts.noun} se queda.`);
      return;
    }
    startTransition(async () => {
      const result = await onMerge(item.id, target.id);
      if (result.error) {
        setError(result.error);
        return;
      }
      setOpen(false);
      toast.success(`«${item.name}» unificada en «${target.name}».`);
    });
  }

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle className="break-words">
            Unificar «{item.name}»
          </DialogTitle>
          <DialogDescription>
            {item.inUse > 0
              ? `${texts.usage(item.inUse)}: pasarán a la que elijas y «${item.name}» desaparecerá.`
              : `«${item.name}» desaparecerá.`}{" "}
            No se puede deshacer.
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-2">
          <Label htmlFor={`${id}-target`}>Se queda</Label>
          <NativeSelect
            id={`${id}-target`}
            value={targetId}
            onChange={(event) => setTargetId(event.target.value)}
            disabled={pending}
          >
            <option value="">Elige {texts.feminine ? "una" : "uno"}</option>
            {others.map((other) => (
              <option key={other.id} value={other.id}>
                {other.name}
              </option>
            ))}
          </NativeSelect>
        </div>
        {error && (
          <p role="alert" className="text-sm text-destructive">
            {error}
          </p>
        )}
        <DialogFooter>
          <Button
            variant="outline"
            onClick={() => setOpen(false)}
            disabled={pending}
          >
            Volver
          </Button>
          <Button variant="destructive" disabled={pending} onClick={merge}>
            {pending ? "Unificando..." : "Unificar"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
