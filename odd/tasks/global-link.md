# Conexión global (0.2.0)

## Specs

- S1: «no se puede instalar a nivel de agentes, por ejemplo como lo hace engram, codegrapht, content7, etc?»
- S2: el usuario aprobó `link --global`, que el servidor arranque sin errores donde no está configurado, y que el agente pueda activarlo desde el chat, siempre dentro del proyecto.

## Tasks

- [x] T1: servidor sin proyecto y `kb_setup` (S2).
- [x] T2: `quodix link --global` y su diagnóstico en `doctor` (S1, S2).
- [x] T3: publicar la versión 0.2.0.

## Log

- L1: Claude Code, Codex, Pi y gentle-shell inician los servidores en la carpeta del proyecto (Windows). Claude Desktop no usa carpetas de proyecto, por lo que no admite la conexión global.
- L2: con Claude Code 2.1.358, una pregunta ajena no cambió nada, y «Usa Quodix con la carpeta docs» configuró el proyecto, indexó y respondió con la cita verificada.
- L3: los restos de descargas interrumpidas de los modelos ahora se borran.
