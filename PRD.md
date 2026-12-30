# PRD: Quodix MCP — Servidor RAG Local-First para Agentes de IA

**Nombre del proyecto:** Quodix MCP

**Versión:** 1.0 (Borrador)

**Fecha:** 30 de diciembre de 2026

**Estado:** En definición

## 1. Resumen Ejecutivo

### Problema

Los agentes de IA modernos orientados a terminal y desarrollo (Claude Code, Codex, Pi Agent, gentle-shell, entre otros) son altamente capaces razonando sobre código, pero carecen de acceso estructurado, confiable y persistente a documentación externa no-código (contratos, manuales técnicos, especificaciones en PDF, normativas o políticas internas). Pegar documentos manualmente satura la ventana de contexto, incrementa costos de tokens y genera alucinaciones cuando el agente intenta responder sin fuentes verificables.

### Solución

Desarrollar **Quodix MCP**, un componente modular de **RAG (Retrieval-Augmented Generation)** instalable de forma **global o local por proyecto** en la máquina del usuario, expuesto de forma estándar mediante **MCP (Model Context Protocol)**. El usuario apunta el componente a un directorio configurable dentro de su proyecto, deposita allí sus archivos y cualquier agente compatible puede consultar esa base de conocimiento obteniendo respuestas fundamentadas, citas exactas y un historial auditable de consultas.

### Propuesta de Valor

* **Agnóstico al agente:** Una sola configuración sirve para Claude Code, Codex, Pi Agent, gentle-shell o cualquier cliente MCP.

* **Privacidad y control local:** Los documentos y los índices viven en la PC del usuario, con soporte para modelos de embeddings locales o remotos.

* **Veracidad comprobable:** Cada respuesta entregada al agente incluye trazabilidad exacta (archivo, página, sección y fragmento literal).

## 2. Objetivos y Métricas de Éxito (KPIs)

| Objetivo | Métrica clave | Meta (MVP) | 
| ----- | ----- | ----- | 
| **Fricción mínima de adopción** | Tiempo desde instalación hasta la primera consulta exitosa vía agente | Menor a 5 minutos | 
| **Precisión y veracidad** | Tasa de respuestas respaldadas por citas verificables en el documento origen | Mayor al 95% | 
| **Rendimiento local** | Latencia de recuperación (búsqueda + reranking) en bases de hasta 500 documentos | Menor a 800 ms (p95) | 
| **Compatibilidad multi-agente** | Agentes CLI/IDE integrados sin adaptadores propietarios | Mínimo 3 clientes MCP validados | 
| **Eficiencia de indexación** | Re-indexación incremental al modificar un archivo existente | Menor a 3 segundos por archivo promedio | 

## 3. Usuarios Objetivo y Casos de Uso

* **Desarrolladores e Ingenieros de Software:** Consultan manuales de APIs legacy, RFCs, arquitectura en PDF o requerimientos de clientes directamente desde Claude Code o Codex sin salir de la terminal.

* **Consultores Técnicos, Legales y de Operaciones:** Analizan contratos, SLAs, licitaciones o normativas internas utilizando agentes de terminal (como Pi Agent o gentle-shell) exigiendo citas textuales exactas para auditoría.

* **Equipos Multiproyecto:** Mantienen bases de conocimiento aisladas por repositorio o cliente, evitando que el contexto del Proyecto A contamine las respuestas del Proyecto B.

## 4. Arquitectura de Instalación e Integración

### Modos de Instalación

1. **Instalación Global:** Un único binario o paquete (`npm i -g quodix`, `pipx install quodix` o binario nativo) disponible en todo el sistema. Permite gestionar múltiples proyectos desde un registro central o detectar automáticamente el proyecto activo según el directorio de trabajo actual (`cwd`).

2. **Instalación Local (por proyecto):** Dependencia o binario aislado dentro de la carpeta del proyecto (ej. `.quodix/`), ideal para compartir la configuración (sin necesariamente subir los índices pesados a Git) mediante un archivo de configuración versionable.

### Integración vía MCP (Model Context Protocol)

Quodix operará como un **servidor MCP** con soporte para transporte `stdio` (estándar para agentes locales como Claude Code, Codex y clientes CLI) y opcionalmente `SSE / Streamable HTTP` para entornos compartidos o demonios en segundo plano.

#### Herramientas (Tools) MCP Expuestas al Agente

| Herramienta MCP | Propósito | Parámetros principales | 
| ----- | ----- | ----- | 
| `kb_search` | Realiza búsqueda híbrida en la base de conocimiento y devuelve fragmentos con citas exactas. | `query`, `top_k`, `filters` (tipo, carpeta, etiquetas), `project_id` | 
| `kb_get_source` | Recupera contexto ampliado (párrafos adyacentes o página completa) a partir de una cita. | `document_id`, `page_number`, `chunk_id` | 
| `kb_list_documents` | Lista los documentos indexados, su estado, fecha de actualización y metadatos. | `project_id`, `folder`, `status` | 
| `kb_history` | Consulta el historial de preguntas previas, respuestas/fragmentos devueltos y agente solicitante. | `limit`, `search_term`, `date_range` | 
| `kb_reindex` | Fuerza la sincronización e indexación incremental del directorio configurado. | `project_id`, `force_full` | 

## 5. Requisitos Funcionales

### 5.1 Gestión de Fuentes y Directorio Configurable (P0)

* **Directorio configurable por proyecto:** El usuario define una o varias rutas (ej. `./docs/knowledge`, `./contratos`) mediante un archivo de configuración (`quodix.config.json` o `quodix.yaml`) o comando CLI.

* **Formatos soportados en MVP:** PDF (texto nativo), Markdown (`.md`), Texto plano (`.txt`), Word (`.docx`).

* **Formatos en Fase 2:** Hojas de cálculo (`.xlsx`, `.csv`), presentaciones (`.pptx`), HTML y soporte OCR para PDFs escaneados.

* **Detección automática de cambios (File Watcher) e indexación incremental:** Uso de hashes SHA-256 por archivo para indexar únicamente archivos nuevos o modificados y eliminar del índice los archivos borrados, sin reprocesar todo el directorio.

* **Reglas de exclusión:** Soporte para un archivo `.quodixignore` (sintaxis tipo `.gitignore`) para omitir borradores, archivos temporales o carpetas sensibles.

### 5.2 Motor RAG y Control de Veracidad (P0)

* **Chunking consciente de estructura:** División de documentos respetando encabezados, párrafos, cláusulas legales y tablas (evitando cortes abruptos a mitad de una cláusula o tabla).

* **Búsqueda Híbrida:** Combinación de búsqueda semántica (vectores) + búsqueda léxica exacta (BM25 / FTS5). Fundamental para contratos y manuales donde importan códigos de error, números de cláusula o nombres propios exactos.

* **Reranking opcional:** Reordenamiento de los top-N resultados para maximizar la precisión del contexto entregado al agente.

* **Umbral de confianza y política anti-alucinación:** Si ningún fragmento supera el umbral mínimo de relevancia, el servidor MCP devuelve explícitamente un estado `NO_RELEVANT_CONTEXT_FOUND` con instrucción estructurada para que el agente indique al usuario que la información no consta en los documentos.

### 5.3 Citas Exactas y Trazabilidad (P0)

Cada fragmento retornado al agente debe incluir un objeto de citación estructurado:

* Ruta relativa y nombre del archivo (`contratos/acuerdo_nivel_servicio.pdf`).

* Número de página exacto (para PDFs) y/o encabezado de sección más cercano (ej. `Sección 4.2 - Penalizaciones`).

* Rango de líneas o posición del fragmento.

* Extracto textual literal (*verbatim quote*) utilizado como evidencia.

* Puntaje de relevancia y hash de versión del archivo al momento de la consulta.

### 5.4 Historial de Consultas y Auditoría (P0)

* **Persistencia local:** Base de datos ligera (SQLite) que registra cada consulta realizada por los agentes: timestamp, proyecto, cliente/agente (si lo reporta), pregunta original, filtros aplicados, fragmentos/citas devueltos y latencia.

* **Acceso al historial:** Consultable mediante CLI (`quodix history`, `quodix history search "cláusula"`), mediante la tool MCP `kb_history`, o exportable a JSON/Markdown/CSV para auditorías o reportes.

* **Retención y limpieza:** Comandos para purgar historial por fecha o proyecto.

### 5.5 Funcionalidades Adicionales de Alto Valor para Usuarios (P1 - P2)

* **Aislamiento de proyectos (Workspaces):** Perfiles independientes por proyecto para evitar fugas de información entre clientes.

* **Proveedores de Embeddings Flexibles (Local-First):**

  * *Modo 100% offline/privado:* Modelos locales vía Ollama, llama.cpp o ONNX Runtime (cero envío de documentos a la nube).

  * *Modo híbrido/nube:* Soporte opcional por API key (OpenAI, Gemini, Voyage, Cohere) si el usuario prioriza velocidad en hardware limitado.

* **Inspector de Recuperación (CLI / TUI / Mini Web UI local):** Comando `quodix test "¿Cuál es el plazo de preaviso?"` para que el usuario vea exactamente qué chunks y citas vería el agente, permitiendo depurar problemas de chunking sin gastar tokens del LLM.

* **Extracción inteligente de tablas y OCR:** Especialmente útil para contratos escaneados y manuales técnicos con tablas de especificaciones.

* **Etiquetado y metadatos personalizables:** Permitir filtrar búsquedas por metadatos (ej. `tipo: contrato`, `año: 2026`, `vigente: true`) inferidos de subcarpetas o de un archivo de metadatos.

* **Auto-configurador de agentes (`setup`):** Comando interactivo `quodix link claude-code` o `quodix link codex` que detecta el archivo de configuración del agente e inyecta el bloque MCP automáticamente sin edición manual de JSON.

* **Control de presupuesto de tokens:** Límite configurable de tokens máximos devueltos por consulta MCP para no saturar la ventana de contexto del agente.

## 6. Requisitos No Funcionales

* **Privacidad y Seguridad:** Por defecto, ningún contenido de archivos ni historial sale de la máquina del usuario. Las credenciales de proveedores externos (si se usan) deben almacenarse en variables de entorno o keychain del sistema operativo, nunca en texto plano dentro del repositorio.

* **Portabilidad:** Compatible con macOS (Apple Silicon e Intel), Linux y Windows (incluyendo WSL2).

* **Almacenamiento embebido (Zero-Infra):** No requerir Docker ni servidores externos para funcionar. Uso de almacenamiento embebido (ej. SQLite con `sqlite-vec` + `FTS5`, o LanceDB) en un único directorio local.

* **Resiliencia:** Si un archivo PDF está corrupto o protegido con contraseña, el indexador debe registrarlo como advertencia y continuar procesando el resto del directorio sin detener el servicio.

## 7. Experiencia de Usuario y Configuración (DX)

### Flujo de Inicio Rápido (CLI)

1. **Inicializar en un proyecto:** `quodix init --dir ./documentacion`

2. **Vincular con el agente:** `quodix link claude-code` (o copiar el bloque MCP estándar para Codex, Pi Agent, gentle-shell).

3. **Indexar y vigilar:** `quodix sync` (o automático al arrancar el servidor MCP).

4. **Consultar desde el agente:** El usuario pregunta normalmente en su agente; el agente invoca `kb_search` y responde citando exactamente documento y página.

### Ejemplo de Archivo de Configuración (`quodix.config.json`)

```json
{
  "project_name": "proyecto-cliente-alpha",
  "knowledge_dirs": ["./docs/manuales", "./legal/contratos"],
  "ignore_patterns": ["**/borradores/**", "*.tmp"],
  "embeddings": {
    "provider": "local-onnx",
    "model": "bge-m3-quantized"
  },
  "retrieval": {
    "mode": "hybrid",
    "top_k": 6,
    "min_score": 0.45,
    "max_tokens_per_response": 3000
  },
  "history": {
    "enabled": true,
    "retention_days": 90
  }
}
```

## 8. Roadmap Propuesto

| Fase | Alcance principal | Entregable clave | 
| ----- | ----- | ----- | 
| **Fase 1: MVP** | CLI + Servidor MCP (`stdio`), instalación global/local, ingesta de PDF/MD/TXT/DOCX, búsqueda híbrida local (SQLite + FTS5 + vectores), citas exactas (archivo + página + texto), historial en SQLite. | Componente funcional operable con Claude Code y cualquier cliente MCP. | 
| **Fase 2: V1.1 (Usabilidad)** | File watcher en segundo plano, comando `link` automático para agentes populares, CLI `test/inspect`, filtros por subcarpeta/metadatos, exportación de historial. | Experiencia plug-and-play y depuración sencilla. | 
| **Fase 3: V2.0 (Documentos Complejos)** | OCR local para PDFs escaneados, parser avanzado de tablas, soporte `.xlsx`/`.pptx`, reranker local, mini dashboard web local para explorar documentos e historial. | Cobertura empresarial para contratos complejos y manuales técnicos densos. | 

## 9. Riesgos y Mitigaciones

| Riesgo | Impacto | Mitigación | 
| ----- | ----- | ----- | 
| **PDFs mal estructurados o escaneados** | Alto: pérdida de precisión en citas y texto incompleto. | Reportar archivos sin capa de texto al indexar e incorporar fallback de OCR opcional. | 
| **Diferencias de implementación MCP entre agentes** | Medio: fallos al invocar herramientas o formatear citas. | Apegarse estrictamente a la especificación oficial de MCP y mantener pruebas de integración con al menos 3 clientes CLI. | 
| **Consumo alto de RAM/CPU con embeddings locales** | Medio: lentitud en equipos modestos durante la indexación inicial. | Usar modelos cuantizados ligeros por defecto, procesamiento por lotes con límite de hilos y opción de proveedor remoto. | 
| **El agente ignora las citas o parafrasea mal** | Alto: pérdida de confianza del usuario. | Devolver citas estructuradas + instrucciones claras en la descripción de la tool MCP exigiendo al agente incluir las referencias textuales. | 