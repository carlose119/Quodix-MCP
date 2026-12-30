# Quodix MCP

[English](README.md) | **Español**

Evidencia verificable para agentes de IA, a partir de tus propios documentos.

> **Estado:** en definición. Todavía no hay una versión instalable.

Quodix será un servidor [MCP](https://modelcontextprotocol.io) que se ejecuta en tu PC. Permitirá que agentes como Claude Code, Codex, Pi Agent o gentle-shell busquen en los contratos, manuales y especificaciones de un proyecto, y que comprueben que cada cita textual existe en el documento.

## Qué hará

- Buscar por significado y por texto exacto en PDF, DOCX, Markdown y TXT.
- Devolver citas con archivo, ubicación y texto literal.
- Verificar citas sin usar IA.
- Guardar un historial local de consultas.
- Mantener separados los documentos de cada proyecto.

## Agentes previstos

- **Con vinculación automática en el MVP:** Claude Code, Codex, Pi Agent, gentle-shell y Claude Desktop.
- **Con guía de configuración manual en el MVP:** OpenCode, Gemini CLI, Cursor y GitHub Copilot en VS Code.
- **Otros:** cualquier cliente MCP compatible con `stdio`, con configuración genérica.

## Privacidad

Quodix no enviará tus documentos a ningún servicio. Los fragmentos que reciba tu agente sí pueden llegar al proveedor del modelo que ese agente use.

## Estado del proyecto

| Fase | Contenido | Estado |
|---|---|---|
| 0 | Validación y comparación con alternativas | En curso: comparación lista, decisión pendiente |
| 1 | MVP | Pendiente |
| 2 | Uso diario | Pendiente |
| 3 | Documentos complejos | Pendiente |

## Documentación

- [PRD.md](PRD.md): requisitos, arquitectura y roadmap.
- [docs/phase-0-results.md](docs/phase-0-results.md): comparación con alternativas.
- [eval/README.md](eval/README.md): documentos ficticios y preguntas para medir la calidad.
- [AGENTS.md](AGENTS.md): instrucciones para agentes de IA que trabajen en este repositorio (en inglés).

## Licencia

[Apache-2.0](LICENSE)
