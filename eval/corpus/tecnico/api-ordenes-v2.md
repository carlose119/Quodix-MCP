# API de órdenes v2

URL base: https://api.lumbrera.example/v2

## Autenticación

Todas las solicitudes requieren un token de acceso en el encabezado Authorization. El token vence a los 45 minutos.

## Crear una orden

POST /orders

Los campos obligatorios son customer_id, currency e items. El campo notes es opcional y admite hasta 500 caracteres.

~~~json
{
  "customer_id": "cus_1029",
  "currency": "USD",
  "items": [{ "sku": "HX-200", "quantity": 2 }]
}
~~~

La respuesta exitosa devuelve el código 201 y el identificador de la orden.

## Idempotencia

Envíe el encabezado Idempotency-Key para reintentar sin duplicar órdenes. La clave se conserva durante 24 horas.

Si se reutiliza una clave con un cuerpo distinto, la API responde 409 con el código IDEMPOTENCY_MISMATCH.

## Límites de uso

Cada cliente puede realizar 120 solicitudes por minuto. Al superar el límite, la API responde 429 e incluye el encabezado Retry-After.

## Paginación

Los listados usan cursores. El parámetro limit acepta valores entre 1 y 100, y su valor predeterminado es 25.

## Errores

| Código | Estado HTTP | Causa |
|---|---|---|
| INVALID_CURRENCY | 422 | La moneda no está habilitada para el cliente |
| OUT_OF_STOCK | 409 | No hay unidades suficientes de un artículo |
| ORDER_LOCKED | 423 | La orden está en preparación y no puede modificarse |
