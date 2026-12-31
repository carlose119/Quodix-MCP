# MVP de Quodix

Requisitos P0 de `PRD.md` (v1.2). Cada tarea es un PR hacia `main`.

## Specs

- S1: RF-01 a RF-07, fuentes e indexación.
- S2: RF-10 a RF-16 con prioridad P0, búsqueda y evidencia.
- S3: RF-20 a RF-22, citas y verificación.
- S4: RF-30 a RF-32, historial.
- S5: RF-40 a RF-45, instalación y diagnóstico.
- S6: «A medida que avance el desarrollo que se vaya creando/actualizando el archivo README.md con la documentación. Y el archivo AGENTS.md con las instrucciones para los agentes».
- S7: «El README.md debe estar en ingles y con una versión de español»; «el AGENTS.md solo en ingles».

## Tasks

- [x] T1: configuración, lectura e indexación incremental con `init` y `sync` (S1, S6, S7).
- [x] T2: embeddings y búsqueda híbrida con `search` (S2).
- [x] T3: reranker y nivel de evidencia (S2).
- [x] T4: verificación de citas con `verify` (S3).
- [x] T5: servidor MCP con `serve`, sincronización al arrancar e historial (S1, S4).
- [x] T6: `link`, `doctor` y `eval` (S5).
- [x] T7: pruebas con los agentes de nivel 1, medición final y publicación en npm (S5).

## Log

- L1: el usuario aprobó construir Quodix, incluir el reranker en el MVP y empezar por la lectura e indexación.
- L2: T1 terminada. `npm run typecheck` y `npm test` pasan en Windows con Node 22; no se probó en macOS ni Linux.
- L3: pendientes que surgieron en T1:
  - Autorizar localmente carpetas externas (PRD, sección 8). Por ahora se rechazan todas.
  - LiteParse puede mezclar el pie de página con una frase que pasa de una columna a otra. Esa frase no se podrá verificar en T4.
  - Un PDF con algunas páginas escaneadas y otras con texto no genera aviso. Resolver con RF-13 en T2.
- L4: la revisión de T1 dejó 13 observaciones. Se corrigieron las de robustez, texto borrado recuperable, títulos sin contenido y lectura de Markdown y DOCX. Quedan para T6:
  - Limitar el tamaño de los archivos: un DOCX muy comprimido puede agotar la memoria.
  - Recuperar un índice dañado. Hoy hay que borrar a mano la base de datos.
  - Escapar caracteres de control en los nombres de archivo que muestra la CLI.
- L5: T2 terminada. Recall@6 de 93,1 % en las preguntas `tuning` (fallan L-08 y T-19). Falta medir la latencia con 500 documentos (T7).
- L6: T3 terminada. Se releen los 6 primeros fragmentos: con 10, la p95 llega a 3,9 s y supera la meta. Corte de `strong` en 0, el punto neutro del modelo: 3 falsas alarmas en 29 y 6 de 7 preguntas sin respuesta detectadas (`tuning`). El reranker tarda 1,4 s (p50) y 2,5 s (p95) en el equipo de la Fase 0.
- L7: `sqlite-vec` no publica binarios para Windows ARM, donde Quodix no funciona. Decidir en T7 si se admite.
- L8: T4 terminada. Acepta las citas válidas de `eval/` y ninguna de las 13 alteradas. El identificador de cita (RF-20) y el aviso de que un documento cambió desde que se emitió una cita (RF-22) necesitan el historial: pasan a T5. Por ahora se avisa si cambió desde la indexación.
- L9: antes del servidor MCP, en T5: que una búsqueda no descargue modelos, limitar los fragmentos que relee el reranker, no ocultar errores de la base de datos y probar el límite entre `weak` y `none`.
- L10: T5 terminada. El servidor funciona con clientes de los protocolos 2026-07-28 y 2025. Prueba manual con Claude Code 2.1.358 en Windows: encontró la adenda vigente, verificó la cita y quedó en el historial. La primera búsqueda tardó 5,1 s por la carga de los modelos.
- L11: antes de T6 se corrigieron los pendientes del historial (L10) y la recuperación de un índice dañado (L4). Sigue pendiente limitar el tamaño de los archivos: decidir en T7.
- L12: T6 terminada. `link` se probó con Claude Code 2.1.358 (conectado) y Codex 0.153.4 (configuración leída), en carpetas aisladas. Falta probar Pi, gentle-shell y Claude Desktop en T7.
- L13: límite conocido: dos proyectos de Quodix dentro del mismo repositorio Git comparten la entrada de Claude Code. `link` avisa antes de reemplazarla.
- L14: T7, primera parte: defensas frente a un proyecto clonado malicioso en `link`, `doctor` y la configuración. Un DOCX que se expande a más de 200 MB se informa como demasiado grande (L4).
- L15: una corrida de `test/link.test.ts` se colgó y no se pudo reproducir en seis corridas más. Causa desconocida. Las pruebas ahora cortan cada comando a los dos minutos para identificarlo si se repite.
- L16: una consulta real con Codex 0.153.4, Pi 1.5.2 y gentle-shell en Windows encontró la adenda vigente y verificó la cita. Pi necesita `exposure: "direct"` para mostrar las tools. No hay una PC con Claude Desktop para probarlo.
- L17: la primera corrida de GitHub Actions pasó en Linux y falló en Windows: `better-sqlite3` 13 intenta compilarse. Se usa la 12.
- L18: medición final en `docs/mvp-results.md`: se cumplen las metas, salvo la actualización de un PDF de 50 páginas con el equipo ocupado. Se corrigió una consulta que llevaba la búsqueda a 6 s con 500 documentos.
- L19: versión 0.1.0 preparada. El paquete se instaló desde cero en Windows, descargó el modelo, indexó y buscó. Las Mac con Intel y Windows en ARM quedan sin soporte. Falta que el usuario publique en npm.
- L20: GitHub Actions detectó que un servidor podía cerrarse si dos agentes abrían un proyecto nuevo a la vez. Se reprodujo (11 de 180 aperturas) y se corrigió (0 de 540).
- L21: Quodix 0.1.0 se publicó en npm el 31 de diciembre de 2026 (UTC), con el mismo código que `v0.1.0`. Se instaló desde npm en una carpeta limpia de Windows y funcionó. Quedan pendientes: probar Claude Desktop, el DOCX con tamaño falso (PR #14), autorizar carpetas externas (L3), el cuelgue sin explicar (L15) y la marca «Quodix».
