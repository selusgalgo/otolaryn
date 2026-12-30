// En el ordenador, el espacio de trabajo es una hoja clara de esquinas
// redondeadas dentro del marco azul marino del menú. El marco se pinta encima
// (una sombra enorme alrededor de un hueco redondeado, `shadow-frame` en
// globals.css) y no recoge clics: la
// página se sigue desplazando entera, como siempre, y pasa por debajo.
// Lo que se queda fijo arriba usa `md:top-2` para no meterse bajo el marco.
export function AppFrame() {
  return (
    <div
      aria-hidden
      data-app-frame
      className="pointer-events-none fixed inset-y-0 right-0 left-60 z-35 hidden overflow-hidden md:block print:hidden"
    >
      <div className="absolute inset-y-2 right-2 left-0 rounded-2xl shadow-frame" />
    </div>
  );
}
