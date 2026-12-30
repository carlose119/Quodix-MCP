# ADR 007: cola de mensajes para eventos de órdenes

Estado: aceptada. Fecha: 14 de agosto de 2025.

## Contexto

El servicio de órdenes llama de forma síncrona a facturación e inventario. Cuando uno de ellos falla, la creación de la orden también falla.

## Decisión

Publicaremos los eventos de órdenes en RabbitMQ. Cada consumidor será idempotente y tendrá su propia cola.

## Alternativas descartadas

- Kafka: el volumen esperado, de unos 40 eventos por segundo, no justifica su costo operativo.
- Tabla de eventos consultada periódicamente: agregaba hasta 30 segundos de demora.

## Consecuencias

Los mensajes que fallen cinco veces pasarán a una cola de descarte. El equipo de guardia recibirá una alerta cuando esa cola supere los 10 mensajes.
