// Las dos columnas de Inicio. En el ordenador, lo destacado va arriba a la
// derecha y lo de hoy a la izquierda; en el móvil, lo destacado es lo primero.
// El orden de lectura es siempre ese: destacado, lo de hoy y el resto. Las
// medidas de las columnas están en globals.css (home-columns).
export const HOME_GRID = "grid items-start gap-4 lg:home-columns";
export const HOME_SPOT = "min-w-0 lg:col-start-2";
export const HOME_MAIN =
  "grid min-w-0 gap-4 lg:col-start-1 lg:row-span-2 lg:row-start-1";
export const HOME_ASIDE = "grid min-w-0 gap-4 lg:col-start-2";
