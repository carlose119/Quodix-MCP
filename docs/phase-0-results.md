# Resultados de la Fase 0

Fecha: 30 de diciembre de 2026. Estado: **recomendación aceptada**; los cambios están en el PRD v1.2.

## Recomendación

Construir Quodix con el stack del PRD, con dos cambios:

1. Usar un reranker local para clasificar la evidencia. La similitud sola no alcanza.
2. Presentar `strong`, `weak` y `none` como una señal orientativa, no como una garantía.

Ninguna alternativa probada combina buena recuperación en español, texto íntegro para citar y verificación de citas. `pdfctx` es la más cercana y la referencia que conviene seguir.

## Método

- **Datos:** el conjunto ficticio de [`eval/`](../eval/README.md). La búsqueda se midió solo con las 36 preguntas `tuning`: 29 con respuesta y 7 sin respuesta.
- **Acierto:** la cita esperada aparece en el texto de los 6 primeros resultados del archivo correcto. Se ignoran espacios, puntuación y mayúsculas. Si hay varias evidencias, deben aparecer todas.
- **Equipo:** Intel Core i5-1135G7, 32 GB de RAM, Windows 11, Node.js 22.23.2, Python 3.12. Todo en CPU.
- **Versiones:** mcp-local-rag 0.24.2, pdfctx 0.4.1, qmd 2.9.0, LiteParse 2.26.0, Transformers.js 4.4.0 y sqlite-vec 0.1.9.
- **Prototipo:** LiteParse en modo Markdown, fragmentos por sección con ruta y títulos, FTS5, embeddings y fusión RRF. No se ajustó después de ver los resultados.

## Recuperación

| Opción | Total | Legal | Técnico | Tiempo por consulta (p50) |
|---|---|---|---|---|
| Prototipo híbrido, multilingual-e5-small | 97 % | 100 % | 93 % | 8 ms |
| mcp-local-rag, multilingual-e5-small | 83 % | 71 % | 93 % | No comparable |
| pdfctx, respuesta completa | 76 % | 71 % | 80 % | 11 ms |
| pdfctx, con embeddings y reranker predeterminados | 76 % | 71 % | 80 % | 3,1 s |
| mcp-local-rag, configuración predeterminada | 59 % | 50 % | 67 % | No comparable |
| qmd, consulta completa | 41 % | 43 % | 40 % | 28 s |

- mcp-local-rag y qmd se ejecutaron por línea de comandos, que carga los modelos en cada consulta. Como servidores serían más rápidos.
- qmd no anuncia soporte para PDF ni DOCX: recibió el texto ya convertido. Encontró el documento correcto en todos los casos, pero devuelve extractos cortos. Un agente podría pedir luego el documento completo.
- pdfctx se midió con las páginas ampliadas que devuelve su búsqueda. Sin ellas obtiene 31 %.

## Modelos de embeddings

Todos en el prototipo, cuantizados a 8 bits.

| Modelo | Híbrido | Solo vectores | Indexar 142 fragmentos | Memoria del proceso |
|---|---|---|---|---|
| multilingual-e5-small | 97 % | 97 % | 4 s | 0,5 GB |
| granite-embedding-97m-multilingual-r2 | 93 % | 93 % | 5 s | 0,6 GB |
| bge-m3 | 93 % | 97 % | 29 s | 1,0 GB |
| embeddinggemma-300m | 97 % | 100 % | 38 s | 1,6 GB |

La búsqueda por texto sola obtuvo 86 %. En esta prueba, la búsqueda híbrida no superó a la vectorial. Se mantiene por los identificadores exactos (RF-11), pero hay que volver a medirla con más documentos.

**Elección:** multilingual-e5-small, por costo y licencia MIT. Las diferencias de calidad entre modelos son de una o dos preguntas.

## Lectura de documentos

Se buscaron 58 citas válidas y 13 alteradas en el texto que extrae cada lector.

| Lector | Válidas encontradas | Alteradas aceptadas |
|---|---|---|
| LiteParse, modo Markdown | 58 de 58 | 0 de 13 |
| pdfctx | 55 de 58 | 0 de 13 |
| LiteParse, modo texto | 54 de 58 | 0 de 13 |

pdfctx perdió una cita con palabras cortadas al final del renglón y dos de celdas con más de una línea.

**Elección:** LiteParse en modo Markdown. Esta prueba incluyó citas de las preguntas `final`, pero no sus búsquedas.

## Archivos ilegibles

- **pdfctx** identificó el escaneado, el dañado y el protegido, y continuó.
- **LiteParse** devuelve un error claro para el dañado y el protegido, y texto vacío para el escaneado.
- **mcp-local-rag** detuvo la sincronización en el PDF dañado y dejó 8 de 27 archivos indexados.

## Detección de preguntas sin respuesta

| Señal | Preguntas válidas conservadas | Sin respuesta rechazadas |
|---|---|---|
| Similitud, multilingual-e5-small | 13 de 29 | 7 de 7 |
| Similitud, bge-m3 | 22 de 29 | 6 de 7 |
| Reranker, bge-reranker-v2-m3 de 8 bits | 25 de 29 | 6 de 7 |

El umbral se eligió con estas mismas preguntas, por lo que el resultado real puede ser peor. El reranker rechazó por error 4 de 29 preguntas válidas y agrega 1,4 s por consulta (p50; p95 de 2,2 s) para seis fragmentos.

## Almacenamiento

sqlite-vec funcionó en Windows. Buscar entre 20.000 vectores aleatorios de 384 dimensiones tomó 55 ms (p95).

## Límites

- Son pocas preguntas: cada una equivale a unos 3 puntos porcentuales.
- El conjunto y el prototipo tienen el mismo autor, lo que favorece al prototipo.
- Los documentos son cortos y ficticios. No se midió una base real de 500 documentos.
- Las alternativas se probaron con sus valores predeterminados y un cambio de modelo, sin una optimización exhaustiva.
- No se probó en macOS ni Linux, ni con agentes reales.
- Los scripts de comparación fueron temporales y no están en el repositorio.

## Cambios propuestos al PRD

| Sección | Cambio |
|---|---|
| RF-12 | Clasificar con un reranker local y presentar el nivel como orientativo |
| RF-16 | Pasar el reranker de Fase 2 al MVP, con opción de desactivarlo |
| Métricas | Medir la latencia por separado: menos de 800 ms sin reranker y menos de 3 s con él |
| Métricas | Agregar el porcentaje de preguntas válidas clasificadas por error como `none` o `weak` |
| Stack | Confirmar LiteParse en modo Markdown y multilingual-e5-small; agregar bge-reranker-v2-m3 |
