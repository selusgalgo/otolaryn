"use client";

import { useEffect, useId, useState, useTransition } from "react";
import {
  ArrowDownIcon,
  ArrowUpIcon,
  PencilSquareIcon,
  TrashIcon,
} from "@heroicons/react/24/outline";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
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
        <ul className="divide-y rounded-lg border">
          {items.map((item, index) => (
            <li
              key={item.id}
              className="flex flex-wrap items-center gap-2 p-2 sm:flex-nowrap"
            >
              {onMove && (
                <div className="flex shrink-0 flex-col">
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
              )}
              <div className="min-w-0 flex-1 basis-40">
                <p
                  className={
                    item.active
                      ? "text-sm font-medium break-words"
                      : "text-sm font-medium break-words text-muted-foreground"
                  }
                >
                  {item.name}
                </p>
                <p className="text-xs text-muted-foreground">
                  {!item.active && `Desactivad${ending} · `}
                  {item.inUse > 0 ? texts.usage(item.inUse) : "Sin usar"}
                </p>
              </div>
              <div className="flex shrink-0 flex-wrap items-center gap-1">
                <NameDialog
                  item={item}
                  texts={texts}
                  maxLength={maxLength}
                  onSave={onSave}
                />
                {item.active ? (
                  <ConfirmButton
                    label="Desactivar"
                    accessibleLabel={`Desactivar: ${item.name}`}
                    title={`¿Desactivar «${item.name}»?`}
                    description={texts.deactivateEffect}
                    confirm="Desactivar"
                    done={`«${item.name}» desactivad${ending}.`}
                    onConfirm={() => onSetActive(item.id, false)}
                  />
                ) : (
                  <ActivateButton item={item} onSetActive={onSetActive} />
                )}
                {onMerge && items.length > 1 && (
                  <MergeDialog
                    item={item}
                    others={items.filter((other) => other.id !== item.id)}
                    texts={texts}
                    onMerge={onMerge}
                  />
                )}
                {item.inUse === 0 && (
                  <ConfirmButton
                    icon={<TrashIcon />}
                    accessibleLabel={`Eliminar: ${item.name}`}
                    title={`¿Eliminar «${item.name}»?`}
                    description="No está en ninguna ficha. Se borra del todo y no se puede deshacer."
                    confirm="Eliminar"
                    done={`«${item.name}» eliminad${ending}.`}
                    destructive
                    onConfirm={() => onRemove(item.id)}
                  />
                )}
              </div>
            </li>
          ))}
        </ul>
      )}
      <NameDialog texts={texts} maxLength={maxLength} onSave={onSave} />
      <p className="text-xs text-muted-foreground">
        Si {texts.feminine ? "una" : "un"} {texts.noun} ya está en alguna ficha
        no se puede eliminar: se desactiva y sigue en esas fichas.
      </p>
    </div>
  );
}

// Añadir (sin item) o cambiar el nombre.
function NameDialog({
  item,
  texts,
  maxLength,
  onSave,
}: {
  item?: CatalogItem;
  texts: CatalogTexts;
  maxLength: number;
  onSave: (id: string | null, name: string) => Promise<Result>;
}) {
  const dialog = useGuardedDialog();
  const ending = texts.feminine ? "a" : "o";

  return (
    <Dialog open={dialog.open} onOpenChange={dialog.onOpenChange}>
      <DialogTrigger asChild>
        {item ? (
          <Button
            variant="ghost"
            size="icon"
            aria-label={`Cambiar: ${item.name}`}
          >
            <PencilSquareIcon />
          </Button>
        ) : (
          <Button variant="outline">Añadir {texts.noun}</Button>
        )}
      </DialogTrigger>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>
            {item ? `Cambiar ${texts.noun}` : `Nuev${ending} ${texts.noun}`}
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

function ActivateButton({
  item,
  onSetActive,
}: {
  item: CatalogItem;
  onSetActive: (id: string, active: boolean) => Promise<Result>;
}) {
  const [pending, startTransition] = useTransition();
  return (
    <Button
      variant="ghost"
      size="sm"
      disabled={pending}
      aria-label={`Activar: ${item.name}`}
      onClick={() =>
        startTransition(async () => {
          const result = await onSetActive(item.id, true);
          if (result.error) toast.error(result.error);
          else toast.success(`«${item.name}» se vuelve a ofrecer.`);
        })
      }
    >
      Activar
    </Button>
  );
}

function ConfirmButton({
  icon,
  label,
  accessibleLabel,
  title,
  description,
  confirm,
  done,
  destructive,
  onConfirm,
}: {
  icon?: React.ReactNode;
  label?: string;
  accessibleLabel: string;
  title: string;
  description: string;
  confirm: string;
  done: string;
  destructive?: boolean;
  onConfirm: () => Promise<Result>;
}) {
  const [open, setOpen] = useState(false);
  const [error, setError] = useState<string>();
  const [pending, startTransition] = useTransition();

  function run() {
    startTransition(async () => {
      const result = await onConfirm();
      if (result.error) {
        setError(result.error);
        return;
      }
      setOpen(false);
      toast.success(done);
    });
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        setError(undefined);
      }}
    >
      <DialogTrigger asChild>
        {icon ? (
          <Button
            variant="ghost"
            size="icon"
            aria-label={accessibleLabel}
            className="text-destructive hover:text-destructive"
          >
            {icon}
          </Button>
        ) : (
          <Button variant="ghost" size="sm" aria-label={accessibleLabel}>
            {label}
          </Button>
        )}
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle className="break-words">{title}</DialogTitle>
          <DialogDescription>{description}</DialogDescription>
        </DialogHeader>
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
          <Button
            variant={destructive ? "destructive" : "default"}
            disabled={pending}
            onClick={run}
          >
            {pending ? "Un momento..." : confirm}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

// Para las variantes que dejan las importaciones (SANYTAS/SANITAS): sus
// fichas y consultas pasan a la elegida y esta desaparece.
function MergeDialog({
  item,
  others,
  texts,
  onMerge,
}: {
  item: CatalogItem;
  others: CatalogItem[];
  texts: CatalogTexts;
  onMerge: (id: string, targetId: string) => Promise<Result>;
}) {
  const id = useId();
  const [open, setOpen] = useState(false);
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
      <DialogTrigger asChild>
        <Button variant="ghost" size="sm" aria-label={`Unificar: ${item.name}`}>
          Unificar
        </Button>
      </DialogTrigger>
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
          <select
            id={`${id}-target`}
            value={targetId}
            onChange={(event) => setTargetId(event.target.value)}
            disabled={pending}
            className="h-9 w-full rounded-lg border border-input bg-background px-2 text-sm disabled:opacity-50"
          >
            <option value="">Elige {texts.feminine ? "una" : "uno"}</option>
            {others.map((other) => (
              <option key={other.id} value={other.id}>
                {other.name}
              </option>
            ))}
          </select>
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
