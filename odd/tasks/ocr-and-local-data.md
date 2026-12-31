# OCR y datos en cada proyecto (0.3.0)

## Specs

- S1: el usuario aprobó leer escaneos, mejorar la calificación de preguntas cortas, contar los títulos en `eval` y mostrar rangos y cobertura en `doctor`.
- S2: «Puedes hacer que la db esten dentro de cada proyecto donde se usan, por ejemplo dentro de un directorio llamado .quodix o algo similar».

## Tasks

- [x] T1: OCR, `eval` y `doctor` (S1).
- [x] T2: datos en `.quodix` y traslado del historial anterior (S2).
- [ ] T3: publicar la versión 0.3.0.

## Log

- L1: Tesseract con `tessdata_fast` leyó en español el recibo de `eval/` sin errores. En documentos reales del usuario, un libro escaneado pasó de 2 a 239 páginas legibles.
- L2: el corte de `strong` no se puede bajar: preguntas cortas con respuesta puntúan igual que otras sin ella. Se cambió la indicación al agente.
- L3: pendiente: un correo o teléfono en una línea que el PDF presenta como título no se relaciona con la pregunta.
- L4: L-27 de `eval/` pregunta por un recibo escaneado. Ya se puede leer, pero el conjunto todavía la marca sin respuesta.
- L5: la revisión encontró dos formas de perder el historial al moverlo y una de usar un índice falso con el nombre en mayúsculas. Se corrigieron con pruebas.
- L6: pendientes de la revisión:
  - La marca `owner` es igual en todos los proyectos de una PC. Quien reciba una carpeta `.quodix` podría usarla para falsificar un índice.
  - Si un repositorio ya tiene `.quodix/index.db` en Git, el `.gitignore` no evita que se suba el nuevo.
  - Un libro escaneado retrasa la indexación de los archivos siguientes.
  - Una búsqueda purgada puede volver si la carpeta de la versión 0.2 no se pudo borrar.
