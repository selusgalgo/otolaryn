"use client";

import { useEffect } from "react";

// Baja al bloque del enlace (/settings/schedule#holidays). El navegador lo
// busca al cargar, cuando aún se ve la silueta de la sección y el bloque no
// existe, así que se hace al pintarla.
export function ScrollToAnchor() {
  useEffect(() => {
    const id = decodeURIComponent(window.location.hash.slice(1));
    if (id) document.getElementById(id)?.scrollIntoView();
  }, []);
  return null;
}
