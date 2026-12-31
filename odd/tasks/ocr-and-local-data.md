# OCR y datos en cada proyecto (0.3.0)

## Specs

- S1: el usuario aprobó leer escaneos, mejorar la calificación de preguntas cortas, contar los títulos en `eval` y mostrar rangos y cobertura en `doctor`.
- S2: «Puedes hacer que la db esten dentro de cada proyecto donde se usan, por ejemplo dentro de un directorio llamado .quodix o algo similar».

## Tasks

- [x] T1: OCR, `eval` y `doctor` (S1).
- [x] T2: datos en `.quodix` y traslado del historial anterior (S2).
- [x] T3: publicar la versión 0.3.0.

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
- L7: 0.3.1, a partir de documentos reales del usuario:
  - LiteParse desordena las palabras cortas de un escaneo. En páginas de una columna se usa el orden original del OCR. Con columnas o tablas puede quedar desorden.
  - Los correos y teléfonos se etiquetan al indexar, porque el modelo no los reconoce solos (L3).
  - Los escaneos se leen después del texto de todos los documentos.
  - `quodix eval` con las 11 preguntas del usuario: 7 de 8 encontradas y 5 de 8 calificadas como débiles por error. La calificación no es confiable con preguntas cortas y personales.
- L8: `eval` superó una vez el límite de dos minutos con toda la salida ya escrita. La PC tenía otras tareas pesadas. No se repitió en 340 comandos ni en 6 corridas de sus pruebas. Causa sin confirmar, como en L15 de `mvp.md`.
- L9: pendientes: avisar que los archivos `.doc` y otros formatos se ignoran, y ocultar el mensaje «Detected N diacritics» de Tesseract.
- L10: 0.3.2. `sync` y `doctor` avisan sobre documentos en formatos no compatibles (L9). LiteParse veía tablas o columnas inexistentes en 45 de las 239 páginas de un libro escaneado: ahora las columnas se detectan con las posiciones de las palabras.
- L11: con 40 preguntas sobre documentos reales, `eval` encuentra 26 de 30 y detecta las 10 sin respuesta. De las 9 falsas alarmas, 7 son preguntas en primera persona sobre un currículum. En manuales y libro son 2 de 21, dentro de la meta. No se cambiaron los umbrales.
- L12: se pidió a los agentes que reformulen las preguntas en primera persona y que reintenten una vez con otras palabras. Una corrida por pregunta con documentos reales: Claude Opus respondió bien 4 de 4 con y sin el cambio, porque ya reformula solo. Claude Haiku encontró un nombre que antes daba por ausente, y las otras 4 respuestas no cambiaron.
- L13: 0.4.0. `quodix open` y `kb_open` muestran la página de una cita con el párrafo resaltado (RF-23). Se dibuja la página como imagen porque los escaneos no tienen texto que resaltar. No se marca la frase exacta: el índice solo guarda la posición de cada bloque.
