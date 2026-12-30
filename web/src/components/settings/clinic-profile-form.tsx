"use client";

import {
  type ReactNode,
  useActionState,
  useEffect,
  useRef,
  useState,
} from "react";
import { ArrowUpTrayIcon, ChevronDownIcon } from "@heroicons/react/24/outline";
import { FileDropzone } from "@/components/patients/file-dropzone";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import type { ClinicProfileFormState } from "@/lib/actions/settings";
import type { ClinicProfile } from "@/lib/types";
import { keepValuesOnSubmit } from "@/lib/form-submit";
import { useSavedFormGuard } from "@/lib/unsaved-changes";
import { cn } from "@/lib/utils";

interface ClinicProfileFormProps {
  action: (
    prevState: ClinicProfileFormState,
    formData: FormData,
  ) => Promise<ClinicProfileFormState>;
  initialProfile: ClinicProfile;
  onSuccess?: () => void;
  // En el asistente de configuración: sus botones en lugar de «Guardar», y lo
  // opcional plegado.
  renderFooter?: (pending: boolean) => ReactNode;
}

const initialState: ClinicProfileFormState = {};

// name/address/phone/email/web/CIF/registro/logo shown on every exported PDF (ficha de paciente,
// tratamiento) — see Configuración → Perfil de la clínica and
// clinic-header.util.ts on the backend. The logo preview is purely local
// state (FileReader → a data: URI) so a newly picked file shows immediately
// without a round-trip; the <input type="file"> itself still carries the
// real File the form submits.
export function ClinicProfileForm({
  action,
  initialProfile,
  onSuccess,
  renderFooter,
}: ClinicProfileFormProps) {
  const [state, formAction, pending] = useActionState(action, initialState);
  const guard = useSavedFormGuard(state.success ? state : null);
  const [logoPreview, setLogoPreview] = useState<string | null>(
    initialProfile.logo,
  );
  const [removeLogo, setRemoveLogo] = useState(false);
  // Se ha elegido otro logotipo o se ha quitado, y aún no se ha guardado.
  const [logoChanged, setLogoChanged] = useState(false);
  // El del teléfono va junto a su campo, que queda lejos de «Guardar».
  const phoneError =
    state.error && /teléfono/i.test(state.error) ? state.error : undefined;
  const phoneRef = useRef<HTMLInputElement>(null);
  const extraRef = useRef<HTMLDetailsElement>(null);
  useEffect(() => {
    if (phoneError) phoneRef.current?.focus();
    // El CIF, la web o el logotipo pueden estar plegados.
    else if (state.error && extraRef.current) extraRef.current.open = true;
  }, [state, phoneError]);
  useEffect(() => {
    if (state.success) setLogoChanged(false);
    if (state.success) onSuccess?.();
    // Solo al llegar una respuesta, no cuando cambia la función.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state]);
  // Bumped by "Quitar" to remount the dropzone empty — its <input> is what
  // the form submits as `logo`, and a file input can't be cleared from here.
  const [dropzoneKey, setDropzoneKey] = useState(0);
  // Con un logotipo, la zona de arrastre se pliega y otro se elige con
  // «Cambiar», que abre el mismo campo de archivo.
  const logoInputRef = useRef<HTMLInputElement>(null);
  const changeLogoRef = useRef<HTMLButtonElement>(null);
  const hasLogo = logoPreview !== null;
  const hadLogo = useRef(hasLogo);
  // Al aparecer o desaparecer la zona de arrastre, el foco sigue a lo que la
  // sustituye: si no, quien usa el teclado se queda sin sitio.
  useEffect(() => {
    if (hadLogo.current === hasLogo) return;
    hadLogo.current = hasLogo;
    if (hasLogo) changeLogoRef.current?.focus();
    else logoInputRef.current?.closest<HTMLElement>("[role=button]")?.focus();
  }, [hasLogo, dropzoneKey]);

  function handleFileSelected(file: File) {
    setRemoveLogo(false);
    setLogoChanged(true);
    const reader = new FileReader();
    reader.onload = () => setLogoPreview(reader.result as string);
    reader.readAsDataURL(file);
  }

  function handleRemoveLogo() {
    setLogoPreview(null);
    setRemoveLogo(true);
    // Quitar uno que solo se había elegido deja las cosas como estaban.
    setLogoChanged(initialProfile.logo !== null);
    setDropzoneKey((key) => key + 1);
  }

  const nameField = (
    <div className="space-y-2">
      <Label htmlFor="name">Nombre de la clínica</Label>
      <Input
        id="name"
        name="name"
        defaultValue={initialProfile.name}
        disabled={pending}
        required
      />
    </div>
  );
  const taglineField = (
    <div className="space-y-2">
      <Label htmlFor="tagline">Subtítulo</Label>
      <Input
        id="tagline"
        name="tagline"
        defaultValue={initialProfile.tagline ?? ""}
        disabled={pending}
        placeholder="p. ej. Otorrinolaringología — Cirugía de cara y cuello"
      />
      <p className="text-xs text-muted-foreground">
        Una frase corta debajo del nombre en la cabecera de los PDF exportados.
      </p>
    </div>
  );
  const contactFields = (
    <>
      <div className="space-y-2">
        <Label htmlFor="address">Dirección</Label>
        <Input
          id="address"
          name="address"
          defaultValue={initialProfile.address ?? ""}
          disabled={pending}
          placeholder="Calle, número, ciudad"
        />
      </div>
      <div className="space-y-2">
        <Label htmlFor="phone">Teléfono</Label>
        <Input
          ref={phoneRef}
          id="phone"
          name="phone"
          defaultValue={initialProfile.phone ?? ""}
          disabled={pending}
          placeholder="954 000 000"
          aria-invalid={!!phoneError}
          aria-describedby={phoneError ? "phone-error" : undefined}
        />
        {phoneError && (
          <p id="phone-error" role="alert" className="text-xs text-destructive">
            {phoneError}
          </p>
        )}
      </div>
    </>
  );
  const otherFields = (
    <>
      <div className="space-y-2">
        <Label htmlFor="email">Email</Label>
        <Input
          id="email"
          name="email"
          defaultValue={initialProfile.email ?? ""}
          disabled={pending}
          placeholder="recepcion@clinica.es"
          type="email"
          autoComplete="email"
        />
      </div>
      <div className="space-y-2">
        <Label htmlFor="website">Web</Label>
        <Input
          id="website"
          name="website"
          defaultValue={initialProfile.website ?? ""}
          disabled={pending}
          placeholder="www.clinica.es"
        />
      </div>
      <div className="space-y-2">
        <Label htmlFor="taxId">CIF</Label>
        <Input
          id="taxId"
          name="taxId"
          defaultValue={initialProfile.taxId ?? ""}
          disabled={pending}
          placeholder="B12345674"
          autoComplete="off"
        />
      </div>
      <div className="space-y-2">
        <Label htmlFor="healthRegistryNumber">N.º de registro sanitario</Label>
        <Input
          id="healthRegistryNumber"
          name="healthRegistryNumber"
          defaultValue={initialProfile.healthRegistryNumber ?? ""}
          disabled={pending}
          placeholder="p. ej. NICA 12345"
          aria-describedby="healthRegistryNumber-hint"
        />
        <p
          id="healthRegistryNumber-hint"
          className="text-xs text-muted-foreground"
        >
          El que da la consejería de sanidad de tu comunidad. Como el resto de
          estos datos, solo sale en los PDF si lo rellenas.
        </p>
      </div>
    </>
  );
  const logoField = (
    <div className="space-y-2">
      <Label htmlFor="logo">Logotipo</Label>
      {logoPreview && (
        // A data: URI (the stored logo or a freshly-picked file) isn't
        // something next/image's remote-loader pipeline applies to.
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={logoPreview}
          alt="Logo de la clínica"
          className="h-20 w-auto max-w-full rounded border bg-white object-contain p-1"
        />
      )}
      {logoPreview && (
        // Dos acciones de distinto peso: cambiar es lo habitual y lleva
        // borde; quitar es lo raro y lo que no se quiere pulsar sin querer,
        // así que va sin borde y en el color de lo que elimina.
        <div className="flex flex-wrap items-center gap-2">
          <Button
            ref={changeLogoRef}
            type="button"
            variant="outline"
            aria-label="Cambiar el logotipo"
            onClick={() => logoInputRef.current?.click()}
            disabled={pending}
          >
            <ArrowUpTrayIcon data-icon="inline-start" />
            Cambiar
          </Button>
          <Button
            type="button"
            variant="ghost"
            aria-label="Quitar el logotipo"
            onClick={handleRemoveLogo}
            disabled={pending}
            className="text-destructive hover:text-destructive"
          >
            Quitar
          </Button>
        </div>
      )}
      <FileDropzone
        key={dropzoneKey}
        id="logo"
        name="logo"
        accept="image/png,image/jpeg,image/webp"
        required={false}
        disabled={pending}
        fileLabel="el logotipo"
        compact
        collapsed={hasLogo}
        inputRef={logoInputRef}
        onFileSelected={handleFileSelected}
      />
      <input
        type="hidden"
        name="removeLogo"
        value={removeLogo ? "true" : "false"}
      />
      <p className="text-xs text-muted-foreground">
        PNG, JPEG o WebP, máx. 1 MB.
      </p>
      {logoChanged && (
        // Ni cambiarlo ni quitarlo se aplica hasta guardar: se dice aquí,
        // junto a lo que se acaba de tocar.
        <p className="text-xs font-medium text-foreground">
          Sin guardar todavía: se aplica al guardar.
        </p>
      )}
    </div>
  );

  return (
    <form
      {...guard.formProps}
      onSubmit={keepValuesOnSubmit(formAction)}
      className={cn("grid gap-4", !renderFooter && "@container")}
    >
      {renderFooter ? (
        <>
          {nameField}
          {contactFields}
          <details
            ref={extraRef}
            className="group rounded-lg border p-4"
            // Un email mal escrito no se vería plegado.
            onInvalidCapture={(event) => {
              event.currentTarget.open = true;
            }}
          >
            <summary className="flex cursor-pointer list-none items-center justify-between gap-4 text-sm font-medium">
              <span>
                Más datos (opcional)
                <span className="block text-xs font-normal text-muted-foreground">
                  Subtítulo, email, web, CIF, registro sanitario y logotipo
                </span>
              </span>
              <ChevronDownIcon className="size-4 shrink-0 transition-transform group-open:rotate-180" />
            </summary>
            <div className="mt-4 grid gap-4">
              {taglineField}
              {otherFields}
              {logoField}
            </div>
          </details>
        </>
      ) : (
        // En Configuración: los datos a la izquierda y el logotipo arriba a
        // la derecha, si el contenedor es lo bastante ancho. El logotipo va
        // después de los datos en el orden de lectura y del teclado, y debajo
        // de ellos en el móvil.
        <div className="grid gap-x-8 gap-y-4 @xl:grid-cols-3">
          <div className="grid gap-4 @xl:col-span-2">
            {nameField}
            {taglineField}
            {contactFields}
            {otherFields}
          </div>
          <div data-slot="logo-column" className="@xl:col-span-1">
            {logoField}
          </div>
        </div>
      )}

      {state.error && !phoneError && (
        <p role="alert" className="text-sm text-destructive">
          {state.error}
        </p>
      )}
      {state.success && !renderFooter && (
        <p role="status" className="text-sm text-success">
          Guardado.
        </p>
      )}
      {renderFooter ? (
        renderFooter(pending)
      ) : (
        <Button type="submit" disabled={pending} className="w-fit">
          {pending ? "Guardando..." : "Guardar"}
        </Button>
      )}
    </form>
  );
}
