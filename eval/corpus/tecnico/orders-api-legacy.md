# Orders API v1 (legacy)

This version is deprecated. It will be shut down on 30 September 2027.

## Authentication

Requests are authenticated with a static API key sent in the X-Api-Key header. Keys do not expire and must be rotated manually.

## Create an order

POST /createOrder

The required fields are clientCode, warehouse and lines. The warehouse field must be a three-letter code.

~~~json
{ "clientCode": "1029", "warehouse": "NTE", "lines": [{ "item": "HX-200", "qty": 2 }] }
~~~

## Retries

Version 1 does not support idempotency. Clients must check for an existing order before retrying a failed request.

## Rate limits

Each API key is limited to 30 requests per minute. Requests over the limit are dropped without a response body.

## Pagination

Lists are paginated with the page parameter. The page size is fixed at 50 records.

## Date format

Dates are returned as DD/MM/YYYY in the server time zone, without an offset.
