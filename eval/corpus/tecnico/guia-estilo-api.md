# Guía de estilo para APIs

## Nombres

Use snake_case para los campos JSON y sustantivos en plural para los recursos.

## Fechas

Represente las fechas en formato ISO 8601 con zona horaria UTC, por ejemplo 2026-04-09T15:30:00Z.

## Importes

Envíe los importes como enteros en la unidad mínima de la moneda. No use números decimales de punto flotante.

## Versionado

Incluya la versión mayor en la ruta. Una versión obsoleta se mantiene durante al menos doce meses después del anuncio.

## Errores

Toda respuesta de error incluye un código estable, un mensaje legible y el identificador de la solicitud. No exponga trazas internas.
