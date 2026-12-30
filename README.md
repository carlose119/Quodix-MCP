# Quodix MCP

Evidencia verificable para agentes de IA, a partir de tus propios documentos.

> **Estado:** en definición. Todavía no hay una versión instalable.

Quodix será un servidor [MCP](https://modelcontextprotocol.io) que se ejecuta en tu PC. Permitirá que agentes como Claude Code, Codex o Pi Agent busquen en los contratos, manuales y especificaciones de un proyecto, y que comprueben que cada cita textual existe en el documento.

## Qué hará

- Buscar por significado y por texto exacto en PDF, DOCX, Markdown y TXT.
- Devolver citas con archivo, ubicación y texto literal.
- Verificar citas sin usar IA.
- Guardar un historial local de consultas.
- Mantener separados los documentos de cada proyecto.

## Privacidad

Quodix no enviará tus documentos a ningún servicio. Los fragmentos que reciba tu agente sí pueden llegar al proveedor del modelo que ese agente use.

## Estado del proyecto

| Fase | Contenido | Estado |
|---|---|---|
| 0 | Validación y comparación con alternativas | Pendiente |
| 1 | MVP | Pendiente |
| 2 | Uso diario | Pendiente |
| 3 | Documentos complejos | Pendiente |

## Documentación

- [PRD.md](PRD.md): requisitos, arquitectura y roadmap.
- [AGENTS.md](AGENTS.md): instrucciones para agentes de IA que trabajen en este repositorio.

## Licencia

[Apache-2.0](LICENSE)
