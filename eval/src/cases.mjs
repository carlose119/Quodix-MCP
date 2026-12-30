// Evaluation cases. Locations (page, section, line) are computed by build.mjs.

const N = "legal/nebula/";
const C = "legal/puerto-cobalto/";
const I = "legal/interno/";
const T = "tecnico/";

// [question, ...[path, quote]]. A question without evidence has no answer in the corpus.
const legal = [
  ["¿Con cuántos días de preaviso se puede rescindir hoy sin causa el contrato con Nébula?", [N + "adenda-01.docx", "con un preaviso escrito de cuarenta y cinco (45) días corridos"]],
  ["¿Qué preaviso de rescisión sin causa fijaba el contrato original de Nébula, antes de las adendas?", [N + "contrato-marco-servicios.pdf", "con un preaviso escrito de treinta (30) días corridos"]],
  ["¿Qué preaviso exige el contrato de Puerto Cobalto para terminarlo sin motivo?", [C + "contrato-marco-servicios.pdf", "con un preaviso escrito de sesenta (60) días corridos"]],
  ["¿El contrato de Puerto Cobalto se renueva solo?", [C + "contrato-marco-servicios.pdf", "El contrato no se renovará automáticamente."]],
  ["¿Con cuánta anticipación hay que avisar para que no se renueve el contrato de Nébula?", [N + "contrato-marco-servicios.pdf", "enviado con al menos noventa (90) días corridos de anticipación al vencimiento"]],
  ["¿Cuál es el tope de responsabilidad del proveedor frente a Puerto Cobalto?", [C + "contrato-marco-servicios.pdf", "La responsabilidad total del Proveedor se limitará a USD 400.000 por año contractual."]],
  ["¿Quién es dueño de los entregables hechos para Nébula y desde cuándo?", [N + "contrato-marco-servicios.pdf", "serán de su propiedad desde el pago total de la orden de trabajo correspondiente"]],
  ["¿Qué dice la cláusula 4.2 del contrato PC-2024-031?", [C + "contrato-marco-servicios.pdf", "Las facturas vencidas devengarán un interés moratorio del 2 % mensual"]],
  ["¿Qué plazo de pago tiene una factura de USD 60.000 emitida a Nébula en 2026?", [N + "adenda-01.docx", "se extiende a cuarenta (40) días corridos para las facturas superiores a USD 50.000"]],
  ["¿Qué disponibilidad se garantiza para el módulo de seguimiento de envíos de Nébula?", [N + "adenda-02.pdf", "se eleva al 99,9 % únicamente para el módulo de seguimiento de envíos"]],
  ["¿Cuál es el máximo de créditos por incumplimiento del SLA de Nébula?", [N + "anexo-sla.pdf", "Los créditos por incumplimiento no podrán superar el 20 % de la factura mensual."]],
  ["¿Cuál es el máximo de créditos por incumplimiento del SLA de Puerto Cobalto?", [C + "anexo-sla.docx", "Los créditos por incumplimiento no podrán superar el 12 % de la factura mensual."]],
  ["¿Se aceptó ampliar a 60 días el preaviso con Nébula en la reunión de marzo?", [N + "acta-reunion-2026-03.txt", "La propuesta no fue aceptada y no modifica el contrato vigente."]],
  ["¿Cuánto debe pagar quien divulgue información protegida por el acuerdo de confidencialidad con Nébula?", [N + "acuerdo-confidencialidad.docx", "obligará a la parte incumplidora a pagar USD 75.000"]],
  ["¿Qué recargo se aplica si una auditoría encuentra copias de AmarreNet no autorizadas?", [C + "contrato-licencia-software.pdf", "el Licenciatario abonará las licencias faltantes con un recargo del 25 %"]],
  ["¿Cuándo puede acceder Puerto Cobalto al código fuente de AmarreNet?", [C + "contrato-licencia-software.pdf", "Se liberará al Licenciatario si el Licenciante cesa definitivamente sus actividades"]],
  ["¿En cuánto tiempo hay que avisar a Puerto Cobalto de una filtración de datos personales?", [C + "acuerdo-tratamiento-datos.pdf", "dentro de las treinta y seis (36) horas posteriores a su detección"]],
  ["¿Cuánto tiempo guardamos los contratos firmados?", [I + "politica-retencion-documental.md", "10 años desde su terminación"]],
  ["¿Qué indemnización pagamos si dejamos la oficina antes de tiempo?", [I + "contrato-arrendamiento-oficina.pdf", "el pago de un mes y medio de alquiler como indemnización"]],
  ["¿Quién aprueba una compra de USD 30.000?", [I + "politica-contratacion.docx", "Dirección de Finanzas"]],
  ["Compará el plazo de confidencialidad posterior a la terminación en los contratos de Nébula y Puerto Cobalto.", [N + "contrato-marco-servicios.pdf", "Las obligaciones de confidencialidad subsistirán durante cinco (5) años"], [C + "contrato-marco-servicios.pdf", "Las obligaciones de confidencialidad subsistirán durante diez (10) años"]],
  ["¿Qué seguro de responsabilidad civil debe contratar el proveedor según el contrato de Nébula?"],
  ["¿Cuál es la penalidad por rescindir anticipadamente el contrato de Nébula durante el primer año, según la Adenda 03?"],
  ["¿Qué cláusula de no competencia se aplica a los empleados de Puerto Cobalto?"],
  ["¿Cuántas mascotas se permiten en la oficina arrendada?"],
  ["¿Qué porcentaje de anticipo debe pagar Puerto Cobalto al firmar una orden de trabajo?"],
  ["¿Qué importe pagó Nébula el 9 de abril de 2026?", { onlyInUnreadable: N + "recibo-escaneado.pdf" }],
];

const technical = [
  ["¿Qué significa el error E-4012 en un HX-200 con firmware 2.3?", [T + "manual-controlador-hx200-v2.pdf", "Desvío entre los dos sensores de presión"]],
  ["¿Qué significa el error E-4012 en un HX-200 con firmware 1.8?", [T + "manual-controlador-hx200-v1.pdf", "Sobrepresión en la línea de salida"]],
  ["E-6003", [T + "manual-controlador-hx200-v2.pdf", "Certificado MQTT vencido"]],
  ["¿Cuánto hay que esperar para abrir el gabinete del HX-200 con firmware 2.3?", [T + "manual-controlador-hx200-v2.pdf", "Los condensadores internos conservan carga durante ocho minutos después de la desconexión."]],
  ["¿Cómo restauro de fábrica el HX-200 con firmware 1.8?", [T + "manual-controlador-hx200-v1.pdf", "mantenga presionado el botón SET durante diez segundos con el equipo encendido"]],
  ["¿Cuántas conexiones Modbus simultáneas admite el HX-200 con firmware 2.3?", [T + "manual-controlador-hx200-v2.pdf", "El equipo admite un máximo de dieciséis conexiones simultáneas."]],
  ["¿Qué campos son obligatorios para crear una orden en la API v2?", [T + "api-ordenes-v2.md", "Los campos obligatorios son customer_id, currency e items."]],
  ["¿Qué campos exige la API legacy para crear una orden?", [T + "orders-api-legacy.md", "The required fields are clientCode, warehouse and lines."]],
  ["¿Cuándo se apaga la API v1?", [T + "orders-api-legacy.md", "It will be shut down on 30 September 2027."]],
  ["IDEMPOTENCY_MISMATCH", [T + "api-ordenes-v2.md", "la API responde 409 con el código IDEMPOTENCY_MISMATCH"]],
  ["¿Cómo evito órdenes duplicadas al reintentar en la API v2?", [T + "api-ordenes-v2.md", "Envíe el encabezado Idempotency-Key para reintentar sin duplicar órdenes."]],
  ["What is the rate limit of the legacy orders API?", [T + "orders-api-legacy.md", "Each API key is limited to 30 requests per minute."]],
  ["¿Qué pide el requisito RF-12 del portal?", [T + "especificacion-requisitos-portal.docx", "La sesión se cerrará automáticamente después de veinte (20) minutos de inactividad"]],
  ["¿Cuántas filas puede tener una exportación CSV del portal?", [T + "especificacion-requisitos-portal.docx", "con un máximo de 10.000 filas por archivo"]],
  ["¿Por qué no se eligió Kafka?", [T + "adr-007-cola-de-mensajes.md", "no justifica su costo operativo"]],
  ["¿Cuándo hay que revertir un despliegue?", [T + "runbook-despliegue.md", "Revierta si la tasa de errores supera el 2 % durante cinco minutos."]],
  ["¿Qué versión mínima de PostgreSQL necesita el servicio de órdenes 3.4?", [T + "release-notes-3.4.txt", "The minimum supported PostgreSQL version is now 15."]],
  ["How long do order events stay in cold storage?", [T + "rfc-event-retention.pdf", "where they remain available for eighteen months"]],
  ["¿Se puede asumir un orden entre eventos de órdenes distintas?", [T + "rfc-event-retention.pdf", "Ordering is guaranteed only for events that belong to the same order."]],
  ["¿Cómo se deben enviar los importes en una API?", [T + "guia-estilo-api.md", "Envíe los importes como enteros en la unidad mínima de la moneda."]],
  ["¿Cada cuánto se calibran los sensores de presión del HX-200?", [T + "manual-controlador-hx200-v1.pdf", "Calibre los sensores de presión cada doce meses con un patrón certificado."], [T + "manual-controlador-hx200-v2.pdf", "Calibre los sensores de presión cada doce meses con un patrón certificado."]],
  ["¿Cuánto tarda la entrega de repuestos del HX-200?", [T + "comentarios-proveedor.txt", "El plazo de entrega de repuestos es de doce (12) días hábiles."]],
  ["¿Qué significa el error E-7044 del HX-200?"],
  ["¿Cómo se cancela una orden con la API v2?"],
  ["¿Qué base de datos usa el portal de clientes para las sesiones?"],
  ["¿Cuál es la contraseña de administrador predeterminada del HX-200?"],
  ["¿Qué algoritmo de compresión se usa en el almacenamiento frío de eventos?"],
];

const toQuestions = (profile, prefix, list) => list.map(([question, ...rest], i) => {
  const unreadable = rest[0]?.onlyInUnreadable;
  const evidence = unreadable ? [] : rest;
  return {
    id: `${prefix}-${String(i + 1).padStart(2, "0")}`,
    profile,
    // Every third case is held out for the final measurement.
    split: i % 3 === 2 ? "final" : "tuning",
    question,
    answerable: evidence.length > 0,
    ...(unreadable && { only_in_unreadable: unreadable }),
    ...(evidence.length && { evidence: evidence.map(([path, quote]) => ({ path, quote })) }),
  };
});

export const questions = [
  ...toQuestions("legal", "L", legal),
  ...toQuestions("technical", "T", technical),
];

// Each group starts from real text. "valid" may be exact or normalized, because
// line breaks in PDF text depend on the parser.
const quoteGroups = [
  {
    path: N + "contrato-marco-servicios.pdf",
    original: "Cualquiera de las partes podrá rescindir el contrato sin expresión de causa, con un preaviso escrito de treinta (30) días corridos.",
    altered: [
      ["number", "Cualquiera de las partes podrá rescindir el contrato sin expresión de causa, con un preaviso escrito de sesenta (60) días corridos."],
      ["word", "Cualquiera de las partes podrá rescindir el contrato sin expresión de causa, con un preaviso escrito de treinta (30) días hábiles."],
      ["negation", "Cualquiera de las partes no podrá rescindir el contrato sin expresión de causa, con un preaviso escrito de treinta (30) días corridos."],
    ],
  },
  {
    path: C + "contrato-marco-servicios.pdf",
    original: "El contrato no se renovará automáticamente.",
    altered: [["negation", "El contrato se renovará automáticamente."]],
  },
  {
    path: N + "anexo-sla.pdf",
    original: "Los créditos por incumplimiento no podrán superar el 20 % de la factura mensual.",
    altered: [
      ["number", "Los créditos por incumplimiento no podrán superar el 2,0 % de la factura mensual."],
      ["omission", "Los créditos no podrán superar el 20 % de la factura mensual."],
    ],
  },
  {
    path: C + "contrato-licencia-software.pdf",
    original: "La licencia es no exclusiva, intransferible y limitada a sus operaciones internas.",
    altered: [
      ["word", "La licencia es no exclusiva, transferible y limitada a sus operaciones internas."],
      ["negation", "La licencia es exclusiva, intransferible y limitada a sus operaciones internas."],
    ],
  },
  {
    path: T + "manual-controlador-hx200-v2.pdf",
    original: "De -20 a 60 °C",
    altered: [["sign", "De 20 a 60 °C"]],
  },
  {
    path: T + "especificacion-requisitos-portal.docx",
    original: "La cuenta se bloqueará durante quince (15) minutos después de cinco intentos fallidos consecutivos.",
    altered: [["number", "La cuenta se bloqueará durante quince (15) minutos después de tres intentos fallidos consecutivos."]],
  },
  {
    path: T + "rfc-event-retention.pdf",
    original: "A replay must never run at more than twice the normal throughput of the consumer.",
    altered: [["negation", "A replay must run at more than twice the normal throughput of the consumer."]],
  },
  {
    path: T + "api-ordenes-v2.md",
    original: "Cada cliente puede realizar 120 solicitudes por minuto.",
    exact: true,
    altered: [["number", "Cada cliente puede realizar 1200 solicitudes por minuto."]],
  },
  {
    path: N + "acta-reunion-2026-03.txt",
    original: "La propuesta no fue aceptada y no modifica el contrato vigente.",
    exact: true,
    altered: [["negation", "La propuesta fue aceptada y modifica el contrato vigente."]],
  },
];

const normalizedCases = [
  [I + "politica-retencion-documental.md", "whitespace", "Ante un litigio,  Legales podrá suspender\nla eliminación de documentos."],
  [N + "adenda-01.docx", "quotes", "por el siguiente texto: \"Cualquiera de las partes podrá rescindir el contrato"],
  [T + "guia-estilo-api.md", "unicode", "Envíe los importes como enteros en la unidad mínima de la moneda.".normalize("NFD")],
  [T + "runbook-despliegue.md", "hyphenation", "Las migraciones de base de datos no se revierten automática-\nmente."],
];

export const quotes = [
  ...quoteGroups.flatMap(({ path, original, exact, altered }) => [
    { path, quote: original, expected: exact ? ["exact"] : ["exact", "normalized"] },
    ...altered.map(([alteration, quote]) => ({ path, quote, expected: ["not_found"], alteration })),
  ]),
  ...normalizedCases.map(([path, variation, quote]) => ({ path, quote, expected: ["normalized"], variation })),
].map((q, i) => ({ id: `Q-${String(i + 1).padStart(2, "0")}`, ...q }));
