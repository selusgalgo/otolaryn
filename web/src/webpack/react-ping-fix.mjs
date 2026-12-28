// Corrige un fallo del React que trae Next 15.5: si los datos de una acción del
// servidor llegan justo mientras React está pintando, no se entera y la
// pantalla se queda en «Guardando…» aunque ya esté guardado, hasta que otra
// cosa la despierta. Solo pasa en producción. Es el arreglo de React
// (https://github.com/facebook/react/pull/36134), que Next 15.5 no incluye y
// Next 16 sí: al pasar a la 16, este archivo y su regla en next.config.ts sobran.
const BUG =
  /\? 0 === \(executionContext & 2\) && prepareFreshStack\(root, 0\)(\s*): \(workInProgressRootPingedLanes \|= pingedLanes\)/;
const FIXED =
  /\? 0 === \(executionContext & 2\)\s*\? prepareFreshStack\(root, 0\)\s*: \(workInProgressRootPingedLanes \|= pingedLanes\)/;

export function fixPing(source) {
  if (FIXED.test(source)) return source;
  if (!BUG.test(source)) {
    // Mejor parar la construcción que volver a publicar el fallo sin saberlo.
    throw new Error(
      "react-ping-fix: el código de React ha cambiado. Comprueba si esta versión de Next ya incluye facebook/react#36134; si es así, quita la regla de next.config.ts.",
    );
  }
  return source.replace(
    BUG,
    "? 0 === (executionContext & 2) ? prepareFreshStack(root, 0) : (workInProgressRootPingedLanes |= pingedLanes)$1: (workInProgressRootPingedLanes |= pingedLanes)",
  );
}

export default fixPing;
