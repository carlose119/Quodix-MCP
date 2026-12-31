# PRD: Quodix MCP — Evidencia verificable para agentes de IA

| | |
|---|---|
| **Versión** | 1.4 |
| **Fecha** | 30 de diciembre de 2026 |
| **Estado** | Fase 1 en curso |
| **Licencia** | Apache-2.0 |
| **Repositorio** | https://github.com/carlose119/Quodix-MCP |

## 1. Resumen ejecutivo

### Problema

Los agentes de IA (Claude Code, Codex, Pi Agent, gentle-shell, Claude Desktop y otros) razonan bien, pero no tienen un acceso confiable a la documentación de un proyecto: contratos, manuales, especificaciones o normativas. Pegar documentos a mano satura la ventana de contexto y cuesta tokens. Además, cuando el agente cita, el usuario no tiene una forma rápida de saber si la cita es real.

### Solución

**Quodix MCP** es un componente RAG open source que se instala en la PC del usuario, de forma global o por proyecto, y se expone mediante **MCP (Model Context Protocol)**. El usuario configura una o varias carpetas con sus archivos. El agente busca allí evidencia, recibe citas exactas y puede comprobar que cada cita existe literalmente en el documento.

### Propuesta de valor

- **Citas comprobables:** Quodix verifica sin IA que un texto citado existe en la fuente e indica dónde.
- **Local por defecto:** documentos, índice, historial y embeddings permanecen en la PC del usuario.
- **Agnóstico al agente:** funciona con clientes compatibles con MCP.
- **Foco en español:** la calidad se mide con documentos y preguntas en español, además de inglés técnico.

### Qué garantiza y qué no

| Quodix garantiza | Quodix no puede garantizar |
|---|---|
| Que una cita verificada existe en el texto extraído del documento | Que el agente interprete bien esa cita |
| Que informa el archivo, su versión y la ubicación de la evidencia | Que el agente use las tools o muestre las citas |
| Que avisa cuando no encuentra evidencia suficiente o hay archivos ilegibles | Que la información no exista en los documentos |

La respuesta final la redacta el agente, no Quodix. Quodix no ofrece asesoramiento legal.

### Alternativas existentes

Comparación basada en la documentación pública de cada proyecto, sin pruebas propias todavía:

| Proyecto | Capacidades publicadas |
|---|---|
| [mcp-local-rag](https://github.com/shinpr/mcp-local-rag) | PDF, DOCX, MD y TXT; búsqueda semántica y por palabras; páginas y líneas; MCP y CLI |
| [pdfctx](https://github.com/StanislavV01/pdfctx) | Página y coordenadas por bloque; tools de navegación y citas; registro de lecturas |
| [qmd](https://github.com/tobi/qmd) | Búsqueda híbrida local con reranking; MCP y CLI |

La Fase 0 los comparó con un prototipo de Quodix usando los mismos documentos. Ninguno cubrió la necesidad completa, por lo que se decidió construir Quodix. Ver [resultados y límites](docs/phase-0-results.md).

## 2. Usuarios y casos de uso

Hay dos perfiles principales. Ambos tienen el mismo peso en la evaluación de calidad.

### Consultores y profesionales legales

- «¿Cuál es el plazo de preaviso para rescindir y en qué cláusula figura?»
- «¿Qué penalidades hay por incumplir el SLA?»
- «Verificá que estas citas del informe sean textuales.»

Necesitan texto literal, página, sección, versión del documento y separación estricta entre clientes.

### Desarrolladores de software

- «¿Qué significa el error `E-4012` según el manual del proveedor?»
- «¿Qué campos exige la API legacy para crear una orden?»
- «¿Este código cumple el requisito RF-12 de la especificación?»

Necesitan encontrar identificadores exactos, conservar tablas y bloques de código, y consultar todo sin salir del agente.

## 3. Objetivos y métricas

La Fase 0 dio una primera medición con pocas preguntas. Las metas se comprueban con el MVP, en el equipo descrito en los [resultados](docs/phase-0-results.md).

| Objetivo | Métrica | Meta del MVP |
|---|---|---|
| Recuperación | Preguntas con la evidencia correcta entre los 6 primeros resultados (recall@6) | ≥ 90 % |
| Integridad de citas | Citas alteradas que `kb_verify_quote` acepta como válidas | 0 en el conjunto de pruebas |
| Ubicación de citas | Citas de PDF con la página correcta | ≥ 99 % |
| Abstención | Preguntas sin respuesta clasificadas como `none` o `weak` | ≥ 85 % |
| Falsas alarmas | Preguntas con respuesta clasificadas por error como `none` o `weak` | ≤ 15 % |
| Latencia sin reranker | Búsqueda p95 con 500 documentos y los modelos cargados | < 800 ms |
| Latencia con reranker | La misma búsqueda, con el reranker activo | < 3 s |
| Adopción | Tiempo desde la instalación hasta la primera consulta, sin contar la descarga del modelo | < 5 min |
| Compatibilidad | Agentes de nivel 1 probados de punta a punta (sección 6.4) | 5 de 5 |
| Reindexación | Actualizar un archivo modificado de hasta 50 páginas con texto nativo | < 10 s |

Los resultados de recuperación y abstención se informan por separado para el perfil legal y el técnico, para que el promedio no oculte un mal resultado en uno de ellos.

## 4. Alcance

### Incluido en el MVP

- PDF con texto nativo, DOCX, Markdown y TXT.
- Búsqueda híbrida, citas, verificación, historial y aislamiento por proyecto.
- CLI y servidor MCP por `stdio`.
- Windows x64, macOS con Apple silicon y Linux con glibc. Las Mac con Intel y Windows en ARM quedan afuera, porque no hay binarios de sus dependencias.

### Fuera del MVP

- Generar respuestas con un LLM propio.
- Indexar código fuente.
- Dashboard web, servidor compartido, usuarios y permisos.
- Embeddings en la nube.
- OCR y extracción avanzada de tablas.

## 5. Requisitos funcionales

Prioridades: **P0** es MVP, **P1** es Fase 2 y **P2** es Fase 3.

### 5.1 Fuentes e indexación

| ID | Prioridad | Requisito |
|---|---|---|
| RF-01 | P0 | Configurar una o varias carpetas por proyecto. |
| RF-02 | P0 | Indexar PDF con texto nativo, DOCX, MD y TXT. |
| RF-03 | P0 | Detectar por SHA-256 archivos nuevos, modificados y borrados, y procesar solo los cambios. |
| RF-04 | P0 | Sincronizar al arrancar el servidor y a pedido, sin bloquear las búsquedas sobre lo ya indexado. |
| RF-05 | P0 | Excluir archivos con `.quodixignore`, usando sintaxis de `.gitignore`. |
| RF-06 | P0 | Registrar archivos corruptos, protegidos o sin texto y continuar con el resto. |
| RF-07 | P0 | Dividir por encabezados, cláusulas, párrafos y bloques de código, conservando la posición de origen. |
| RF-08 | P1 | Vigilar las carpetas y sincronizar los cambios automáticamente. |
| RF-09 | P2 | Soportar tablas complejas, XLSX, CSV, PPTX y HTML. |
| RF-48 | P1 | Leer con OCR local las páginas de PDF sin texto e indicar en cada cita que se leyó de una imagen. |

### 5.2 Búsqueda y evidencia

| ID | Prioridad | Requisito |
|---|---|---|
| RF-10 | P0 | Combinar búsqueda léxica (FTS5) y semántica mediante Reciprocal Rank Fusion. |
| RF-11 | P0 | Encontrar identificadores exactos, como `E-4012`, `RF-12` o «cláusula 8.3». |
| RF-12 | P0 | Clasificar la evidencia como `strong`, `weak` o `none` según el puntaje del reranker, con umbrales calibrados, e informar que el nivel es orientativo. |
| RF-13 | P0 | Informar en cada búsqueda si hay archivos ilegibles o pendientes que podrían afectar el resultado. |
| RF-14 | P0 | Respetar un límite configurable de tokens por respuesta, sin cortar citas. |
| RF-15 | P0 | Filtrar por carpeta y tipo de archivo. |
| RF-16 | P0 | Reordenar los resultados con un reranker local que se puede desactivar. Sin él, el nivel de evidencia es `unrated`. |
| RF-17 | P1 | Filtrar por metadatos, como `cliente`, `vigente` o `versión`. |

El nivel de evidencia puede equivocarse: no reemplaza la lectura de las citas. `none` significa «no se encontró evidencia en los archivos indexados», nunca «el dato no existe».

### 5.3 Citas y verificación

| ID | Prioridad | Requisito |
|---|---|---|
| RF-20 | P0 | Incluir en cada resultado el ID de cita, la ruta relativa, el texto literal, la ubicación y el hash del archivo. |
| RF-21 | P0 | Verificar una cita contra el texto extraído y devolver `exact`, `normalized` o `not_found`, con todas sus ubicaciones. |
| RF-22 | P0 | Avisar cuando el archivo cambió o se borró después de emitir la cita. |
| RF-23 | P1 | Abrir el PDF en la página de la cita con el texto resaltado. |
| RF-24 | P2 | Comparar versiones de un documento y mostrar los cambios por cláusula. |
| RF-25 | P2 | Declarar vigencia y jerarquía, por ejemplo, qué adenda reemplaza una cláusula. |

La ubicación depende del formato:

| Formato | Ubicación |
|---|---|
| PDF | Página física, sección si se detecta y coordenadas |
| DOCX | Sección y número de párrafo; el formato no guarda páginas fiables |
| MD y TXT | Encabezado, si existe, y rango de líneas |

`normalized` solo tolera diferencias de espacios, saltos de línea, guiones de corte de palabra, comillas tipográficas y forma Unicode. Nunca ignora cambios de palabras, números, signos o negaciones.

### 5.4 Historial

| ID | Prioridad | Requisito |
|---|---|---|
| RF-30 | P0 | Guardar fecha, cliente informado, consulta recibida, filtros, citas devueltas, nivel de evidencia y latencia. |
| RF-31 | P0 | Buscar en el historial desde la CLI y MCP, siempre dentro del proyecto activo. |
| RF-32 | P0 | Desactivar el historial, definir su retención y purgarlo. |
| RF-33 | P1 | Exportar a JSON, CSV y Markdown un informe con consultas y evidencia. |

El servidor solo ve la consulta que envía el agente, que puede diferir de la pregunta del usuario. Tampoco ve la respuesta final. La documentación y los informes deben aclararlo.

### 5.5 Instalación y diagnóstico

| ID | Prioridad | Requisito |
|---|---|---|
| RF-40 | P0 | Instalar globalmente o como dependencia del proyecto. |
| RF-41 | P0 | Vincular los agentes de nivel 1 con `quodix link`, mostrando el cambio antes de aplicarlo y guardando un respaldo. |
| RF-42 | P0 | Probar búsquedas sin usar un LLM. |
| RF-43 | P0 | Diagnosticar modelo, índice, permisos, archivos ilegibles y vínculo con el agente. |
| RF-44 | P0 | Medir la calidad con preguntas y evidencia esperada definidas por el usuario. |
| RF-45 | P0 | Mostrar con `quodix link --print` la configuración MCP para vincular a mano cualquier otro cliente. |
| RF-47 | P0 | Conectar un agente a todos los proyectos con `quodix link --global`. Cada proyecto conserva su aislamiento, y donde Quodix no está configurado el servidor arranca sin hacer cambios. |
| RF-46 | P1 | Vincular los agentes de nivel 2 con `quodix link`. |

## 6. Interfaz

### 6.1 Tools MCP

| Tool | Propósito | Parámetros |
|---|---|---|
| `kb_search` | Buscar evidencia | `query`, `top_k?`, `folder?`, `type?` |
| `kb_get_source` | Ampliar el contexto de una cita | `citation_id`, `context?` |
| `kb_verify_quote` | Comprobar una cita textual | `quote`, `path?` |
| `kb_open` | Abrir la fuente de una cita en la pantalla, a pedido del usuario | `citation_id` |
| `kb_list_documents` | Listar documentos y su estado | `folder?`, `status?` |
| `kb_history` | Consultar búsquedas anteriores | `search?`, `from?`, `to?`, `limit?` |
| `kb_sync` | Sincronizar los cambios | Ninguno |
| `kb_setup` | Configurar un proyecto que todavía no usa Quodix, a pedido del usuario | `folders` |

- Ninguna tool recibe el proyecto como parámetro: es la carpeta donde arranca el servidor. `kb_setup` solo acepta carpetas dentro de ella.
- Reconstruir el índice o purgar datos solo es posible desde la CLI.
- Las tools devuelven datos estructurados y una versión en texto para clientes que no los muestren.
- Las descripciones piden al agente citar las fuentes, verificar las citas textuales y comunicar la falta de evidencia.

Ejemplo de respuesta de `kb_search`:

```json
{
  "evidence": "strong",
  "results": [
    {
      "citation_id": "c_7f3a91",
      "path": "contratos/acuerdo_nivel_servicio.pdf",
      "location": { "page": 12, "section": "8.3 Rescisión" },
      "quote": "Cualquiera de las partes podrá rescindir el contrato con un preaviso de treinta (30) días.",
      "file_sha256": "9b1c…",
      "stale": false
    }
  ],
  "coverage": { "indexed": 48, "pending": 0, "unreadable": 2 }
}
```

### 6.2 CLI

| Comando | Función |
|---|---|
| `quodix init --dir ./documentos` | Crear la configuración |
| `quodix link <agente>` | Vincular un agente, por ejemplo `gentle-shell` |
| `quodix link <agente> --global` | Vincular un agente a todos los proyectos |
| `quodix link --print` | Mostrar la configuración para vincular a mano |
| `quodix sync [--rebuild]` | Sincronizar o reconstruir el índice |
| `quodix search "plazo de preaviso"` | Ver la evidencia que recibiría el agente |
| `quodix verify "texto citado"` | Verificar una cita |
| `quodix open "texto citado"` | Ver la página de una cita con el fragmento resaltado |
| `quodix history [search \| purge]` | Consultar o purgar el historial |
| `quodix eval preguntas.yaml` | Medir la calidad |
| `quodix doctor` | Diagnosticar problemas |
| `quodix serve` | Iniciar el servidor MCP |

### 6.3 Configuración

`quodix.config.json` se puede versionar en Git. No contiene credenciales ni texto de los documentos.

```json
{
  "project_name": "proyecto-cliente-alpha",
  "knowledge_dirs": ["./docs/manuales", "./legal/contratos"],
  "retrieval": {
    "top_k": 6,
    "rerank": true,
    "max_tokens_per_response": 3000
  },
  "history": {
    "enabled": true,
    "retention_days": 90
  }
}
```

### 6.4 Agentes compatibles

| Nivel | Agentes | Compromiso |
|---|---|---|
| 1 | Claude Code, Codex, Pi Agent, gentle-shell y Claude Desktop | `quodix link` y pruebas de punta a punta en el MVP |
| 2 | OpenCode, Gemini CLI, Cursor y GitHub Copilot en VS Code | Guía de configuración manual en el MVP; `quodix link` en la Fase 2 |
| 3 | Cualquier otro cliente MCP con `stdio` | Configuración genérica, sin pruebas específicas |

- Claude Desktop está en el nivel 1 porque permite usar Quodix sin terminal, algo importante para consultores y profesionales legales.
- gentle-shell usa el soporte MCP de Pi, pero puede tener su propia carpeta de configuración. Por eso se vincula y se prueba por separado.
- Pi y gentle-shell leen la configuración MCP del proyecto solo si el usuario marcó el proyecto como confiable. `quodix link` debe avisarlo.
- Un agente sube de nivel cuando cumple el compromiso correspondiente, no antes.

## 7. Arquitectura

```mermaid
flowchart LR
  A[Agente] -->|stdio| M[Servidor MCP]
  C[CLI] --> K
  M --> K
  subgraph K[Core]
    I[Ingesta]
    S[Búsqueda híbrida]
    V[Verificador de citas]
    E[Embeddings locales]
  end
  D[(Documentos: solo lectura)] --> I
  I --> E
  S --> E
  I --> DB[(SQLite: índice e historial)]
  S --> DB
  V --> DB
```

### 7.1 Principios

- MCP y CLI usan el mismo core; no duplican lógica.
- Los documentos del usuario nunca se modifican.
- El verificador es determinista y no usa modelos.
- Cada proyecto tiene su propia base de datos.
- El índice se puede reconstruir desde los documentos; el historial no, por lo que reconstruir el índice no debe borrarlo.

### 7.2 Stack

| Pieza | Elección | Motivo |
|---|---|---|
| Lenguaje | TypeScript sobre Node.js LTS | Un solo lenguaje y distribución sencilla por npm |
| Protocolo | SDK oficial de MCP para TypeScript | Mantenido por el proyecto MCP |
| PDF | LiteParse, modo Markdown | Conservó todas las citas de la Fase 0; Apache-2.0 y coordenadas |
| DOCX | mammoth | No requiere LibreOffice |
| Almacenamiento | SQLite, FTS5 y `sqlite-vec` | Embebido, sin servicios externos |
| Embeddings | `multilingual-e5-small` en ONNX, 8 bits | Calidad similar a modelos más pesados, con menor costo; MIT |
| Reranker | `bge-reranker-v2-m3` en ONNX, 8 bits | Mejor detección de preguntas sin respuesta en la Fase 0; Apache-2.0 |

`sqlite-vec` todavía es anterior a la versión 1.0, por lo que su acceso queda aislado en un módulo. La alternativa es LanceDB.

### 7.3 Compatibilidad con MCP

La revisión `2026-07-28` de MCP eliminó el handshake `initialize` y dejó obsoletas funciones como Roots y Sampling. Quodix debe:

- probarse con la revisión actual y con clientes que todavía usen la `2025-11-25`;
- no depender de Roots, Sampling ni sesiones del protocolo;
- usar `stdio` en el MVP. Si luego se necesita HTTP, se usará Streamable HTTP, no el transporte HTTP+SSE obsoleto.

### 7.4 Instalación y ubicación de datos

- **Global:** `npm i -g quodix`; una instalación sirve para todos los proyectos.
- **Local:** `npm i -D quodix`; fija la versión para el equipo.

El índice y el historial se guardan en la carpeta `.quodix` de cada proyecto. Los modelos se guardan en la carpeta de datos del usuario y se comparten.

- `.quodix` incluye un `.gitignore` que excluye todo su contenido, para no publicar por accidente el texto de documentos privados.
- Quodix solo usa los datos creados en la misma PC. Un repositorio clonado podría traer un índice con texto falso y hacer que se confirmen citas inventadas.

`quodix link` registra la ruta del proyecto de forma explícita cuando el cliente no garantiza el directorio de trabajo.

## 8. Requisitos no funcionales

### Seguridad y privacidad

- **Sin envíos por parte de Quodix:** no transmite documentos, consultas ni telemetría. La única conexión necesaria descarga el modelo en el primer uso, con verificación de integridad.
- **Alcance de la privacidad:** los fragmentos que recibe el agente pueden enviarse al proveedor de su LLM. La instalación debe advertirlo.
- **Contenido no confiable:** los documentos pueden incluir instrucciones maliciosas. Quodix los entrega marcados como datos, pero no puede impedir por completo que el agente las siga.
- **Límite de carpetas:** se rechazan rutas fuera del proyecto, salvo autorización local del usuario, y no se siguen enlaces simbólicos dentro de las carpetas. Un repositorio clonado no puede concederse ese permiso desde su configuración.
- **Datos en reposo:** el índice y el historial contienen texto sensible sin cifrar. Se restringen al usuario del sistema y se recomienda cifrado de disco.
- **Borrado:** eliminar un documento quita su texto del índice. Las citas guardadas en el historial permanecen hasta su purga o vencimiento, y la CLI debe informarlo.

### Confiabilidad

- Varios agentes pueden consultar el mismo proyecto a la vez; solo un proceso escribe en el índice.
- Una indexación interrumpida conserva la última versión válida de cada documento.
- Cambiar de modelo de embeddings exige reconstruir los vectores. Quodix lo detecta y no mezcla modelos.
- Un documento problemático no detiene el servidor.

## 9. Evaluación de calidad

El conjunto de pruebas ficticio está en [`eval/`](eval/README.md) y debe cumplir estos mínimos:

- entre 20 y 30 documentos, repartidos entre contratos y documentación técnica;
- al menos 50 preguntas, repartidas entre ambos perfiles;
- al menos 10 preguntas sin respuesta en los documentos;
- citas alteradas en números, negaciones y palabras para probar el verificador.

El repositorio es público: solo se suben documentos ficticios o con licencia que permita redistribuirlos. Los documentos reales se evalúan localmente.

Una parte de las preguntas se reserva para la medición final y no se usa para ajustar umbrales.

## 10. Roadmap

### Fase 0: validación (terminada)

- Crear el conjunto de pruebas.
- Comparar parser, modelos de embeddings y alternativas existentes.
- Probar la instalación de dependencias nativas en Windows, macOS y Linux.

**Criterio de salida:** decisión documentada de construir, extender un proyecto existente o cambiar el stack, con resultados medidos.

### Fase 1: MVP

- Requisitos P0.
- Guía de inicio, pruebas con los agentes de nivel 1 y guías para los de nivel 2.

**Criterio de salida:** metas de la sección 3 cumplidas, o ajustadas con una justificación documentada.

### Fase 2: uso diario

- Vigilancia de carpetas y metadatos.
- Vinculación automática de los agentes de nivel 2.
- PDF con la cita resaltada e informes de evidencia.

### Fase 3: documentos complejos

- OCR, tablas y más formatos.
- Comparación de versiones, vigencia y jerarquía de documentos.

## 11. Riesgos

| Riesgo | Impacto | Mitigación |
|---|---|---|
| Existen alternativas maduras | Alto | Compararlas en la Fase 0 antes de construir |
| El agente ignora las tools o interpreta mal la evidencia | Alto | Descripciones claras, citas verificables y pruebas de punta a punta |
| El parser altera el orden o el texto de un PDF | Alto | Medir la extracción y permitir abrir la fuente original |
| Un escaneo ilegible se confunde con falta de información | Alto | Informar la cobertura en cada búsqueda |
| Filtración entre clientes | Alto | Base por proyecto y proyecto fijado al arrancar |
| Instrucciones maliciosas en documentos | Alto | Marcar el contenido como datos, tools sin acciones destructivas y advertencia al usuario |
| `sqlite-vec` cambia o se abandona | Medio | Aislarlo en un módulo y mantener LanceDB como alternativa |
| Diferencias entre clientes y versiones de MCP | Medio | Pruebas con clientes reales y dos revisiones del protocolo |
| PC con pocos recursos | Medio | Modelo pequeño, lotes acotados y búsqueda léxica mientras se generan los vectores |

## 12. Decisiones

| Decisión | Estado |
|---|---|
| Usuarios principales: consultores, legales y desarrolladores | Tomada |
| TypeScript | Tomada |
| Open source con Apache-2.0 | Tomada |
| Construir Quodix en lugar de extender una alternativa | Tomada en la Fase 0 |
| LiteParse, `multilingual-e5-small` y `bge-reranker-v2-m3` | Tomada en la Fase 0 |
| Reranker en el MVP, con opción de desactivarlo | Tomada en la Fase 0 |
| Agentes compatibles, por niveles (sección 6.4) | Tomada; se revisa con los resultados de las pruebas |
| Disponibilidad de la marca «Quodix» | Pendiente; el nombre no figuraba en npm ni PyPI el 30 de diciembre de 2026 |
| Sin soporte para Mac con Intel ni Windows en ARM en la primera versión | Tomada; se revisa si se publican los binarios |
