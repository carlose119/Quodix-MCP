# Runbook: despliegue del servicio de órdenes

## Ventana permitida

Los despliegues a producción se realizan de lunes a jueves, entre las 10:00 y las 16:00. Los viernes solo se admiten correcciones urgentes aprobadas por la persona de guardia.

## Pasos

1. Verifique que el pipeline de la rama main haya terminado sin errores.
2. Anuncie el despliegue en el canal de operaciones.
3. Ejecute el despliegue gradual al 10 % del tráfico.
4. Espere 15 minutos y revise la tasa de errores.
5. Complete el despliegue al 100 %.

~~~bash
deployctl release orders --version 3.4.0 --traffic 10
~~~

## Reversión

Revierta si la tasa de errores supera el 2 % durante cinco minutos.

~~~bash
deployctl rollback orders --to previous
~~~

Las migraciones de base de datos no se revierten automáticamente. Consulte al equipo de datos antes de restaurar una versión anterior del esquema.
