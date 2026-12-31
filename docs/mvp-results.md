# Resultados del MVP

Fecha: 30 de diciembre de 2026. Mismo equipo que la [Fase 0](phase-0-results.md): Intel Core i5-1135G7, 32 GB de RAM, Windows 11, todo en CPU.

## Calidad

Medida con `quodix eval` y las 18 preguntas `final` de [`eval/`](../eval/README.md), que no se usaron para ajustar la búsqueda ni los umbrales.

| Métrica | Meta | Preguntas `tuning` | Preguntas `final` |
|---|---|---|---|
| Evidencia entre los 6 primeros resultados | ≥ 90 % | 27 de 29 (93 %) | 14 de 14 (100 %) |
| Sin respuesta clasificadas como `none` o `weak` | ≥ 85 % | 6 de 7 (86 %) | 4 de 4 (100 %) |
| Con respuesta clasificadas por error como `none` o `weak` | ≤ 15 % | 3 de 29 (10 %) | 1 de 14 (7 %) |
| Citas alteradas aceptadas por el verificador | 0 | 0 de 13 | No aplica |

En las preguntas `final`, los perfiles legal y técnico encontraron 7 de 7 cada uno. La falsa alarma es T-15.

## Velocidad

Con 500 documentos y los modelos cargados. Son copias del conjunto de pruebas, más un PDF de 50 páginas.

| Operación | Meta | Resultado |
|---|---|---|
| Búsqueda sin reranker, p95 | < 800 ms | 68 ms |
| Búsqueda con reranker, p95 | < 3 s | 2,7 s |
| Actualizar un PDF de 50 páginas | < 10 s | 8,1 s; 11,4 s con el equipo ocupado |
| Indexar los 500 documentos | Sin meta | Entre 77 y 121 s |
| Sincronizar sin cambios | Sin meta | 1 s |
| Verificar una cita | Sin meta | 1 s, incluido el arranque |

La primera medición de búsqueda dio 6 s (p95), por una consulta de SQLite que se repetía para cada fragmento. Se corrigió sin cambiar los resultados.

## Agentes

Una consulta real con cada uno, en Windows: Claude Code 2.1.358, Codex 0.153.4, Pi 1.5.2 y gentle-shell encontraron la adenda vigente y verificaron la cita. Claude Desktop no se probó.

## Límites

- Son 18 preguntas: cada una equivale a más de 5 puntos porcentuales.
- El conjunto es ficticio, sus documentos son cortos y tiene el mismo autor que Quodix. Los documentos reales pueden dar peores resultados. `quodix eval` permite medirlos.
- Las 500 copias se parecen mucho entre sí. Sirven para medir velocidad, no calidad.
- Las preguntas `final` ya se vieron. Para una próxima medición independiente hacen falta preguntas nuevas.
