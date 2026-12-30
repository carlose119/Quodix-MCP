# Quodix MCP

[English](README.md) | **Español**

Evidencia verificable para agentes de IA, a partir de tus propios documentos.

> **Estado:** desarrollo inicial. Indexa y busca documentos, y verifica citas, desde la línea de comandos. Los agentes todavía no pueden usarlo y no está publicado en npm.

Quodix será un servidor [MCP](https://modelcontextprotocol.io) que se ejecuta en tu PC. Permitirá que agentes como Claude Code, Codex, Pi Agent o gentle-shell busquen en los contratos, manuales y especificaciones de un proyecto, y que comprueben que cada cita textual existe en el documento.

## Qué hará

- Buscar por significado y por texto exacto en PDF, DOCX, Markdown y TXT.
- Devolver citas con archivo, ubicación y texto literal.
- Verificar citas sin usar IA.
- Guardar un historial local de consultas.
- Mantener separados los documentos de cada proyecto.

## Probarlo desde el código fuente

Requiere Node.js 22 o posterior.

```bash
git clone https://github.com/carlose119/Quodix-MCP.git
cd Quodix-MCP
npm ci
npm run build
npm link
```

Después, desde la carpeta de tu proyecto:

```bash
quodix init --dir ./docs   # crea quodix.config.json; repite --dir para más carpetas
quodix sync                # indexa los documentos nuevos, modificados y borrados
quodix search "plazo de preaviso"
quodix verify "treinta (30) días"   # comprueba una cita palabra por palabra, sin IA
```

- El primer `sync` descarga dos modelos (unos 725 MB) desde Hugging Face. Tus documentos nunca se envían.
- `quodix search` muestra los fragmentos con su archivo, página, sección o línea. Puedes acotarla con `--folder` y `--type`.
- Cada búsqueda estima su evidencia como `strong` (fuerte), `weak` (débil) o `none` (ninguna). Puede equivocarse: revisa los fragmentos.
- La estimación agrega entre uno y tres segundos por búsqueda. Usa `rerank: false` para desactivarla y no descargar su modelo de 590 MB.
- `quodix verify` solo tolera espacios, saltos de línea, cortes de palabra y estilos de comillas. Si cambia un número, una palabra, un signo o una mayúscula, la cita no se encuentra.
- Una cita verificada existe en el documento, pero puede engañar fuera de contexto: «se renovará» también está dentro de «no se renovará». Lee el fragmento que se muestra.
- `quodix sync` muestra los archivos que no puede leer, como escaneos, archivos dañados o protegidos con contraseña.
- Para excluir archivos, crea `.quodixignore` en la carpeta del proyecto. Usa la sintaxis de `.gitignore`.
- Las carpetas deben estar dentro del proyecto. Los enlaces simbólicos se omiten.
- El índice contiene el texto de tus documentos, sin cifrar. Se guarda en tu carpeta de datos de usuario, fuera del proyecto.

Opciones de `quodix.config.json`:

```json
{
  "project_name": "mi-proyecto",
  "knowledge_dirs": ["./docs"],
  "retrieval": { "top_k": 6, "max_tokens_per_response": 3000, "rerank": true }
}
```

## Agentes previstos

- **Con vinculación automática en el MVP:** Claude Code, Codex, Pi Agent, gentle-shell y Claude Desktop.
- **Con guía de configuración manual en el MVP:** OpenCode, Gemini CLI, Cursor y GitHub Copilot en VS Code.
- **Otros:** cualquier cliente MCP compatible con `stdio`, con configuración genérica.

## Privacidad

Quodix no enviará tus documentos a ningún servicio. Los fragmentos que reciba tu agente sí pueden llegar al proveedor del modelo que ese agente use.

## Estado del proyecto

| Fase | Contenido | Estado |
|---|---|---|
| 0 | Validación y comparación con alternativas | Terminada |
| 1 | MVP | En curso |
| 2 | Uso diario | Pendiente |
| 3 | Documentos complejos | Pendiente |

## Documentación

- [PRD.md](PRD.md): requisitos, arquitectura y roadmap.
- [docs/phase-0-results.md](docs/phase-0-results.md): comparación con alternativas.
- [eval/README.md](eval/README.md): documentos ficticios y preguntas para medir la calidad.
- [AGENTS.md](AGENTS.md): instrucciones para agentes de IA que trabajen en este repositorio (en inglés).

## Licencia

[Apache-2.0](LICENSE)
