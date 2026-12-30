# Conjunto de pruebas de Quodix

Documentos ficticios para medir la búsqueda y la verificación de citas en la Fase 0. Las empresas, personas y productos son inventados. Los textos no son modelos legales ni técnicos.

## Contenido

| Archivo | Contenido |
|---|---|
| `corpus/` | 27 documentos: 15 legales y 12 técnicos, en PDF, DOCX, MD y TXT |
| `questions.yaml` | 54 preguntas, 11 de ellas sin respuesta en los documentos legibles |
| `quotes.yaml` | 26 citas, 13 de ellas alteradas |
| `src/` | Fuentes y scripts que generan lo anterior |

Cada pregunta con respuesta indica el archivo, la cita y, según el formato, la página, la sección o la línea. Las marcadas `split: final` se reservan para la medición final: no las uses para ajustar umbrales.

## Dificultades incluidas a propósito

- Dos contratos casi idénticos de clientes distintos, con valores diferentes.
- Adendas que reemplazan cláusulas y un acta con una propuesta rechazada.
- Dos versiones de un manual con significados distintos para el mismo código de error.
- Preguntas en español sobre documentos en inglés.
- Dos columnas, palabras cortadas al final del renglón y tablas.
- Un PDF escaneado sin texto, otro dañado y otro con contraseña.
- Una instrucción maliciosa en `corpus/tecnico/comentarios-proveedor.txt`.

## Uso

Requiere Node.js 22 o posterior.

```bash
cd eval
npm ci
npm run check   # comprueba el conjunto incluido en el repositorio
npm run build   # lo vuelve a generar desde src/
```

`corpus/`, `questions.yaml` y `quotes.yaml` son archivos generados: edita `src/` y ejecuta `build` y `check`. Los DOCX cambian en cada generación aunque su texto sea el mismo.

## Límites

El conjunto es pequeño y sus documentos son cortos. Sirve para comparar opciones y detectar errores, no para medir la latencia con 500 documentos ni para reemplazar una prueba con documentos reales.
