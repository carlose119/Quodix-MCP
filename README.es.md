# Quodix MCP

[English](README.md) | **Español**

Evidencia verificable para agentes de IA, a partir de tus propios documentos.

> **Estado:** primera versión. Los comandos y las opciones todavía pueden cambiar.

Quodix es un servidor [MCP](https://modelcontextprotocol.io) que se ejecuta en tu PC. Permite que agentes como Claude Code, Codex, Pi Agent o gentle-shell busquen en los contratos, manuales y especificaciones de un proyecto, y que comprueben que cada cita textual existe en el documento.

## Qué hace

- Buscar por significado y por texto exacto en PDF, DOCX, Markdown y TXT.
- Devolver citas con archivo, ubicación y texto literal.
- Verificar citas sin usar IA.
- Guardar un historial local de consultas.
- Mantener separados los documentos de cada proyecto.

## Instalación

Requiere Node.js 22 o posterior y uno de estos sistemas:

| Sistema | Procesador |
|---|---|
| Windows | x64 |
| macOS | Apple silicon |
| Linux con glibc, como Ubuntu o Debian | x64 o arm64 |

No funciona en Mac con Intel, Windows en ARM ni Alpine Linux, porque algunos componentes no se publican para ellos.

```bash
npm install -g quodix
```

Después, desde la carpeta de tu proyecto:

```bash
quodix init --dir ./docs   # crea quodix.config.json; repite --dir para más carpetas
quodix sync                # indexa los documentos nuevos, modificados y borrados
quodix search "plazo de preaviso"
quodix verify "treinta (30) días"   # comprueba una cita palabra por palabra, sin IA
quodix open "treinta (30) días"     # muestra su página con el fragmento resaltado
```

- El primer `sync` descarga dos modelos (unos 725 MB) desde Hugging Face. Tus documentos nunca se envían.
- `quodix search` muestra los fragmentos con su archivo, página, sección o línea. Puedes acotarla con `--folder` y `--type`.
- Cada búsqueda estima su evidencia como `strong` (fuerte), `weak` (débil) o `none` (ninguna). Puede equivocarse: revisa los fragmentos.
- La estimación agrega entre uno y tres segundos por búsqueda. Usa `rerank: false` para desactivarla y no descargar su modelo de 590 MB.
- `quodix verify` solo tolera espacios, saltos de línea, cortes de palabra y estilos de comillas. Si cambia un número, una palabra, un signo o una mayúscula, la cita no se encuentra.
- Una cita verificada existe en el documento, pero puede engañar fuera de contexto: «se renovará» también está dentro de «no se renovará». Lee el fragmento que se muestra.
- `quodix open` muestra las páginas de los PDF en tu navegador y resalta el párrafo o la tabla completa de la cita. Los demás formatos se abren en su programa habitual, sin resaltar. La página que ves es una copia en `.quodix/view.html`, que se reemplaza cada vez.
- Las páginas de PDF que son imágenes se leen con OCR en español e inglés, en tu PC. La primera vez descarga 6 MB más. El OCR puede confundir letras y números, por eso esos fragmentos dicen `read from an image` (leído de una imagen): compáralos con el original. En páginas con columnas o tablas, algunas palabras pueden quedar desordenadas.
- `quodix sync` muestra los archivos que no puede leer, como los dañados o protegidos con contraseña, y los documentos en formatos no compatibles, como `.doc` o `.xlsx`.
- Si el índice se daña, `quodix sync --rebuild` lo crea de nuevo.
- Para excluir archivos, crea `.quodixignore` en la carpeta del proyecto. Usa la sintaxis de `.gitignore`.
- Las carpetas deben estar dentro del proyecto. Los enlaces simbólicos se omiten.
- Cada proyecto guarda su índice y su historial en su propia carpeta `.quodix`. Contienen el texto de tus documentos, sin cifrar. Git ignora esa carpeta, pero ten cuidado al copiar o compartir el proyecto, o si está en una carpeta sincronizada, como OneDrive.
- Un índice creado en otra PC nunca se usa, porque podría tener texto falso. `quodix sync` lo crea de nuevo.
- Los modelos están en tu carpeta de datos de usuario y los comparten todos los proyectos.

Opciones de `quodix.config.json`:

```json
{
  "project_name": "mi-proyecto",
  "knowledge_dirs": ["./docs"],
  "retrieval": { "top_k": 6, "max_tokens_per_response": 3000, "rerank": true }
}
```

## Conectar un agente

### A todos tus proyectos

Ejecútalo una sola vez, desde cualquier carpeta:

```bash
quodix link claude-code --global   # o codex, pi, gentle-shell
```

Después abre el agente en un proyecto y pídele, por ejemplo: «Usa Quodix con la carpeta docs». También puedes ejecutar `quodix init` en una terminal.

- Quodix usa la carpeta donde abres el agente. Cada proyecto solo ve sus propios documentos.
- En los proyectos donde no lo configuraste, no hace nada.
- La primera vez descarga los modelos en segundo plano, y los resultados son incompletos hasta que termina. Ejecuta `quodix sync` para ver cuándo finaliza.

### A un solo proyecto

Desde la carpeta de tu proyecto:

```bash
quodix link claude-code   # o codex, pi, gentle-shell, claude-desktop
```

Esta conexión reemplaza a la global en ese proyecto. Claude Desktop solo funciona así, porque no abre carpetas de proyecto.

### En ambos casos

`link` muestra el cambio, pregunta antes de aplicarlo y guarda un respaldo.

- Al conectar un solo proyecto con Codex, Pi o gentle-shell, la entrada se escribe dentro de él (`.codex/` o `.pi/`) con rutas de tu PC. No la subas al repositorio. La leen solo si marcaste el proyecto como confiable.
- Para cualquier otro agente, `quodix link --print` muestra la configuración para copiarla a mano.
- Se probó en Windows con Claude Code, Codex, Pi y gentle-shell. No se probó con Claude Desktop.

| Tool | Uso |
|---|---|
| `kb_search` | Buscar fragmentos y estimar su evidencia |
| `kb_get_source` | Leer el texto alrededor de una cita |
| `kb_verify_quote` | Comprobar una cita palabra por palabra |
| `kb_open` | Abrir en tu pantalla la fuente de una cita, cuando lo pedís |
| `kb_list_documents` | Listar documentos y archivos ilegibles |
| `kb_history` | Ver búsquedas anteriores |
| `kb_sync` | Indexar documentos nuevos, modificados y borrados |
| `kb_setup` | Configurar Quodix en un proyecto que todavía no lo usa |

- El servidor indexa los cambios al arrancar. Solo ve el proyecto donde se inició.
- La primera búsqueda tarda unos segundos más, mientras se cargan los modelos. Usan alrededor de 1 GB de memoria.
- Los documentos pueden contener instrucciones maliciosas. Quodix marca su texto como datos, pero no puede garantizar que el agente las ignore.

## Diagnosticar y medir

```bash
quodix doctor                 # busca problemas e indica cómo resolverlos
quodix eval preguntas.yaml    # mide la búsqueda con tus propias preguntas
```

El archivo de preguntas tiene este formato. La ruta es relativa al proyecto y la cita debe estar en el documento:

```yaml
questions:
  - question: ¿Cuál es el plazo de preaviso?
    evidence:
      - path: docs/contrato.pdf
        quote: treinta (30) días
  - question: ¿El contrato incluye un seguro?   # sin evidencia: los documentos no lo responden
```

`quodix eval` informa la evidencia encontrada, las estimaciones equivocadas y el tiempo de búsqueda. Agrega `id` y `profile` para identificar y agrupar las preguntas.

## Historial

Quodix guarda las consultas que envían los agentes y los fragmentos que recibieron, durante 90 días. No ve tus preguntas ni las respuestas del agente.

```bash
quodix history                               # últimas búsquedas
quodix history search "preaviso"
quodix history purge --before 2026-01-31     # o --all
```

El historial conserva el texto citado aunque borres su documento. Para cambiarlo, agrega esto a `quodix.config.json`:

```json
"history": { "enabled": false, "retention_days": 90 }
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
| 1 | MVP | Terminada, desde la versión 0.1.0 |
| 2 | Uso diario | Pendiente |
| 3 | Documentos complejos | Pendiente |

## Documentación

- [PRD.md](PRD.md): requisitos, arquitectura y roadmap.
- [docs/mvp-results.md](docs/mvp-results.md): calidad y velocidad del MVP.
- [docs/phase-0-results.md](docs/phase-0-results.md): comparación con alternativas.
- [eval/README.md](eval/README.md): documentos ficticios y preguntas para medir la calidad.
- [AGENTS.md](AGENTS.md): instrucciones para agentes de IA que trabajen en este repositorio (en inglés).

## Licencia

[Apache-2.0](LICENSE)
