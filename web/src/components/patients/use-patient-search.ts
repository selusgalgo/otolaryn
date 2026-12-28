"use client";

import { useEffect, useState } from "react";
import { searchPatientsAction } from "@/lib/actions/patients";
import type { Patient } from "@/lib/types";

// La búsqueda de pacientes mientras se escribe (nombre, documento o teléfono):
// espera a que se deje de teclear y descarta lo que llega tarde. La comparten
// el buscador de la cita y el de Inicio.
export function usePatientSearch(query: string) {
  const [results, setResults] = useState<Patient[]>([]);
  const [searching, setSearching] = useState(false);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    if (!query.trim()) {
      setResults([]);
      return;
    }
    let cancelled = false;
    setSearching(true);
    setFailed(false);
    const timer = setTimeout(() => {
      searchPatientsAction(query)
        .then((found) => {
          if (!cancelled) setResults(found);
        })
        .catch(() => {
          if (cancelled) return;
          setResults([]);
          setFailed(true);
        })
        .finally(() => {
          if (!cancelled) setSearching(false);
        });
    }, 300);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [query]);

  return { results, searching, failed };
}
