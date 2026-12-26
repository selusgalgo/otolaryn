"use client";

import { useState } from "react";
import { PlusIcon } from "@heroicons/react/24/outline";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { UserForm } from "@/components/users/user-form";
import { createUserAction } from "@/lib/actions/users";
import type { UserFormState } from "@/lib/actions/users";
import type { Role } from "@/lib/types";

interface CreateUserDialogProps {
  // Defaults to the admin's own tenant (createUserAction, tenant comes
  // from the caller's own JWT). superadmin's clinic overview page passes
  // createTenantUserAction bound to the chosen clinic instead — same form,
  // different tenant.
  action?: (
    prevState: UserFormState,
    formData: FormData,
  ) => Promise<UserFormState>;
  // En el asistente de configuración: qué se añade y con qué rol de partida.
  label?: string;
  defaultRole?: Role;
  variant?: "default" | "outline";
}

export function CreateUserDialog({
  action = createUserAction,
  label = "Nuevo usuario",
  defaultRole,
  variant,
}: CreateUserDialogProps) {
  const [open, setOpen] = useState(false);

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button variant={variant}>
          <PlusIcon data-icon="inline-start" />
          {label}
        </Button>
      </DialogTrigger>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{label}</DialogTitle>
        </DialogHeader>
        <UserForm
          action={action}
          defaultRole={defaultRole}
          submitLabel="Crear usuario"
          submitIcon={<PlusIcon data-icon="inline-start" />}
          onSuccess={() => setOpen(false)}
        />
      </DialogContent>
    </Dialog>
  );
}
