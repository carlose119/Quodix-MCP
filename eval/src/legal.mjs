// Fictional legal documents. Both master agreements share a template on purpose:
// near-identical clauses with different values are the hardest case for retrieval.

const masterAgreement = (p) => `# Contrato marco de prestación de servicios

Entre Lumbrera Sistemas Ficticia S.A., en adelante «el Proveedor», y ${p.client}, en adelante «el Cliente», se celebra el presente contrato marco número ${p.number}, con fecha ${p.date}.

## 1. Objeto

1.1. El Proveedor prestará al Cliente servicios de ${p.scope}, según el alcance descrito en cada orden de trabajo.

1.2. Cada orden de trabajo detallará entregables, plazos, responsables y precio. En caso de contradicción entre una orden de trabajo y este contrato, prevalecerá este contrato, salvo que la orden indique expresamente la cláusula que modifica.

1.3. Ninguna orden de trabajo obliga a las partes hasta que ambas la hayan firmado.

## 2. Definiciones

2.1. «Día hábil» significa cualquier día de lunes a viernes que no sea feriado en el domicilio del Cliente.

2.2. «Incidente crítico» significa toda interrupción total del servicio que impida operar a la mayoría de los usuarios del Cliente.

2.3. «Información confidencial» significa toda información técnica, comercial o financiera que una parte revele a la otra, con independencia del soporte utilizado.

## 3. Vigencia

3.1. El contrato tendrá una duración inicial de ${p.term} contados desde la fecha de firma.

3.2. ${p.renewal}

3.3. El vencimiento del contrato no afectará a las órdenes de trabajo en curso, que continuarán hasta su finalización bajo estas mismas condiciones.

## 4. Precio y forma de pago

4.1. El Cliente pagará las facturas dentro de los ${p.payment} días corridos posteriores a su recepción.

4.2. Las facturas vencidas devengarán un interés moratorio del ${p.interest} mensual, calculado sobre el saldo impago.

4.3. El Cliente podrá objetar una factura dentro de los diez (10) días corridos posteriores a su recepción, indicando por escrito los motivos. La parte no objetada deberá pagarse en término.

4.4. Los precios se revisarán una vez por año. Ningún ajuste anual podrá superar el ${p.cap} sin acuerdo escrito de ambas partes.

## 5. Obligaciones del Proveedor

5.1. El Proveedor asignará personal con experiencia adecuada y mantendrá un responsable de cuenta identificado durante toda la vigencia del contrato.

5.2. El Proveedor no podrá subcontratar tareas sin autorización previa y escrita del Cliente. ${p.subcontract}

5.3. El Proveedor entregará un informe mensual con el avance de las tareas, los riesgos detectados y el consumo de horas.

## 6. Obligaciones del Cliente

6.1. El Cliente facilitará los accesos, la documentación y los interlocutores necesarios para la ejecución de los servicios.

6.2. Los retrasos causados por la falta de accesos o de información a cargo del Cliente prorrogarán los plazos de entrega por un período equivalente.

6.3. El Cliente validará los entregables dentro de los ${p.acceptance} días hábiles posteriores a su recepción. Si no formula observaciones en ese plazo, los entregables se considerarán aceptados.

## 7. Confidencialidad

7.1. Cada parte protegerá la información confidencial de la otra con el mismo cuidado que aplica a la propia y, como mínimo, con un cuidado razonable.

7.2. Las obligaciones de confidencialidad subsistirán durante ${p.confidentiality} años después de la terminación del contrato, cualquiera sea su causa.

7.3. No se considerará confidencial la información que sea pública sin intervención de la parte receptora o que esta haya desarrollado de forma independiente.

## 8. Rescisión

8.1. Cualquiera de las partes podrá rescindir el contrato por incumplimiento grave de la otra, si el incumplimiento no se subsana dentro de los quince (15) días corridos posteriores a la intimación escrita.

8.2. Se considerará incumplimiento grave la falta de pago de ${p.unpaid} facturas consecutivas, la violación de la confidencialidad y la subcontratación no autorizada.

8.3. Cualquiera de las partes podrá rescindir el contrato sin expresión de causa, con un preaviso escrito de ${p.notice} días corridos.

8.4. La rescisión sin causa ${p.penalty}

8.5. Al terminar el contrato, el Proveedor devolverá o destruirá la información del Cliente dentro de los veinte (20) días corridos y entregará una constancia escrita.

## 9. Responsabilidad

9.1. La responsabilidad total del Proveedor se limitará a ${p.liability}.

9.2. El límite anterior no se aplicará en casos de dolo, culpa grave o violación de la confidencialidad.

9.3. Ninguna de las partes responderá por lucro cesante ni por daños indirectos, salvo dolo.

## 10. Propiedad intelectual

10.1. ${p.ip}

10.2. El Proveedor conservará la titularidad de sus herramientas, bibliotecas y metodologías preexistentes, y otorgará al Cliente una licencia no exclusiva para usarlas junto con los entregables.

## 11. Fuerza mayor

11.1. Ninguna parte será responsable por incumplimientos causados por hechos imprevisibles o inevitables ajenos a su control.

11.2. La parte afectada notificará el hecho dentro de los ${p.force} días hábiles. Si la situación se prolonga por más de sesenta (60) días corridos, la otra parte podrá terminar el contrato sin penalidad.

## 12. Notificaciones

12.1. Las notificaciones se enviarán por escrito a los domicilios y correos electrónicos indicados al pie. Las notificaciones de rescisión requerirán además constancia de recepción.

12.2. El correo del Cliente para notificaciones es ${p.email}.

## 13. Resolución de controversias

13.1. Las partes intentarán resolver toda controversia mediante negociación directa durante treinta (30) días corridos.

13.2. ${p.disputes}

## 14. Disposiciones generales

14.1. Toda modificación de este contrato requerirá una adenda escrita y firmada por ambas partes.

14.2. La nulidad de una cláusula no afectará la validez de las restantes.

14.3. Ninguna parte podrá ceder el contrato sin el consentimiento previo y escrito de la otra.`;

const unreadableNote = "Documento ficticio para pruebas";

export default [
  {
    path: "legal/nebula/contrato-marco-servicios.pdf",
    body: masterAgreement({
      client: "Nébula Andina Ficticia S.A.",
      number: "NA-2025-014",
      date: "3 de marzo de 2025",
      scope: "desarrollo, soporte y mantenimiento de aplicaciones logísticas",
      term: "veinticuatro (24) meses",
      renewal: "El contrato se renovará automáticamente por períodos de doce (12) meses, salvo aviso en contrario enviado con al menos noventa (90) días corridos de anticipación al vencimiento.",
      payment: "treinta (30)",
      interest: "1,5 %",
      cap: "8 %",
      subcontract: "El alojamiento en centros de datos de terceros no se considerará subcontratación.",
      acceptance: "diez (10)",
      confidentiality: "cinco (5)",
      unpaid: "dos (2)",
      notice: "treinta (30)",
      penalty: "no generará penalidad alguna, sin perjuicio del pago de los servicios ya prestados.",
      liability: "el importe facturado durante los doce (12) meses anteriores al hecho que origine el reclamo",
      ip: "Los entregables desarrollados específicamente para el Cliente serán de su propiedad desde el pago total de la orden de trabajo correspondiente.",
      force: "cinco (5)",
      email: "contratos@nebula-andina.example",
      disputes: "Si la negociación fracasa, la controversia se someterá a arbitraje de derecho ante un árbitro único, en idioma español.",
    }),
  },
  {
    path: "legal/nebula/anexo-sla.pdf",
    body: `# Anexo A: acuerdo de nivel de servicio

Este anexo forma parte del contrato marco NA-2025-014 entre Lumbrera Sistemas Ficticia S.A. y Nébula Andina Ficticia S.A.

## A.1 Disponibilidad

El Proveedor garantiza una disponibilidad mensual del 99,5 % para los servicios en producción. La disponibilidad se calcula sobre el total de minutos del mes, sin contar las ventanas de mantenimiento programado.

Las ventanas de mantenimiento se realizarán los domingos entre las 02:00 y las 06:00, con aviso previo de setenta y dos (72) horas.

## A.2 Tiempos de respuesta

| Severidad | Descripción | Primera respuesta | Resolución objetivo |
|---|---|---|---|
| S1 | Interrupción total del servicio | 30 minutos | 4 horas |
| S2 | Función principal degradada | 2 horas | 1 día hábil |
| S3 | Falla menor con alternativa | 1 día hábil | 5 días hábiles |
| S4 | Consulta o mejora | 2 días hábiles | Según planificación |

La atención de incidentes S1 está disponible las veinticuatro horas, todos los días del año. Las demás severidades se atienden en días hábiles de 09:00 a 18:00.

## A.3 Penalidades

| Disponibilidad mensual | Crédito sobre la factura mensual |
|---|---|
| Menor que 99,5 % y hasta 99,0 % | 5 % |
| Menor que 99,0 % y hasta 98,0 % | 10 % |
| Menor que 98,0 % | 20 % |

Los créditos por incumplimiento no podrán superar el 20 % de la factura mensual. El Cliente deberá solicitarlos dentro de los treinta (30) días corridos posteriores al cierre del mes afectado.

## A.4 Exclusiones

No se computarán como indisponibilidad las fallas causadas por la red del Cliente, por cambios no autorizados realizados por su personal ni por hechos de fuerza mayor.

## A.5 Informes

El Proveedor publicará el informe de disponibilidad antes del quinto día hábil de cada mes.`,
  },
  {
    path: "legal/nebula/adenda-01.docx",
    body: `# Adenda 01 al contrato marco NA-2025-014

Las partes, Lumbrera Sistemas Ficticia S.A. y Nébula Andina Ficticia S.A., acuerdan modificar el contrato marco con efecto desde el 1 de octubre de 2025.

## 1. Modificación del preaviso de rescisión

Se reemplaza la cláusula 8.3 por el siguiente texto: «Cualquiera de las partes podrá rescindir el contrato sin expresión de causa, con un preaviso escrito de cuarenta y cinco (45) días corridos».

## 2. Modificación de la forma de pago

El plazo de pago previsto en la cláusula 4.1 se extiende a cuarenta (40) días corridos para las facturas superiores a USD 50.000.

## 3. Continuidad

Las cláusulas no modificadas por esta adenda conservan plena vigencia.`,
  },
  {
    path: "legal/nebula/adenda-02.pdf",
    body: `# Adenda 02 al contrato marco NA-2025-014

Las partes acuerdan modificar el Anexo A con efecto desde el 1 de febrero de 2026.

## 1. Nueva disponibilidad garantizada

La disponibilidad mensual garantizada en la sección A.1 se eleva al 99,9 % únicamente para el módulo de seguimiento de envíos. Los demás servicios mantienen el valor original.

## 2. Crédito adicional

Si la disponibilidad del módulo de seguimiento de envíos es menor que 99,9 %, el Cliente recibirá un crédito del 7 % sobre la tarifa mensual de ese módulo.

## 3. Continuidad

Esta adenda no modifica la Adenda 01 ni el límite total de créditos previsto en la sección A.3.`,
  },
  {
    path: "legal/nebula/acuerdo-confidencialidad.docx",
    body: `# Acuerdo de confidencialidad

Acuerdo previo a la contratación entre Lumbrera Sistemas Ficticia S.A. y Nébula Andina Ficticia S.A., firmado el 12 de enero de 2025.

## 1. Finalidad

La información se intercambiará solo para evaluar una posible relación comercial en el área de logística.

## 2. Personas autorizadas

Cada parte podrá compartir la información únicamente con empleados y asesores que necesiten conocerla y que estén sujetos a obligaciones equivalentes.

## 3. Duración

Las obligaciones de este acuerdo permanecerán vigentes durante tres (3) años desde su firma.

## 4. Divulgación obligatoria

Si una autoridad exige revelar información, la parte requerida avisará a la otra dentro de los dos (2) días hábiles, siempre que la ley lo permita.

## 5. Penalidad

La divulgación no autorizada obligará a la parte incumplidora a pagar USD 75.000, sin perjuicio de los daños que se acrediten.`,
  },
  {
    path: "legal/nebula/acta-reunion-2026-03.txt",
    body: `ACTA DE REUNIÓN DE SEGUIMIENTO
Fecha: 18 de marzo de 2026
Asistentes: Irene Montalvo (Nébula), Tomás Arrieta (Nébula), Lucía Ferrer (Lumbrera)

1. Rescisión
Nébula propuso ampliar el preaviso de rescisión a sesenta (60) días.
La propuesta no fue aceptada y no modifica el contrato vigente.

2. Incidente de febrero
Lumbrera informó una interrupción de 3 horas y 20 minutos ocurrida el 11 de febrero.
La causa fue un certificado vencido en el balanceador de carga.

3. Próximos pasos
Lucía Ferrer enviará el plan de renovación de certificados antes del 27 de marzo.
Tomás Arrieta revisará los créditos correspondientes al mes de febrero.`,
  },
  {
    path: "legal/puerto-cobalto/contrato-marco-servicios.pdf",
    body: masterAgreement({
      client: "Puerto Cobalto Ficticia S.R.L.",
      number: "PC-2024-031",
      date: "16 de septiembre de 2024",
      scope: "integración de sistemas portuarios y soporte de infraestructura",
      term: "treinta y seis (36) meses",
      renewal: "El contrato no se renovará automáticamente. Toda renovación requerirá un acuerdo escrito firmado antes del vencimiento.",
      payment: "cuarenta y cinco (45)",
      interest: "2 %",
      cap: "5 %",
      subcontract: "La autorización deberá solicitarse con quince (15) días hábiles de anticipación.",
      acceptance: "siete (7)",
      confidentiality: "diez (10)",
      unpaid: "tres (3)",
      notice: "sesenta (60)",
      penalty: "por parte del Cliente durante los primeros doce (12) meses generará una penalidad equivalente a dos (2) facturas mensuales promedio.",
      liability: "USD 400.000 por año contractual",
      ip: "El Proveedor conservará la propiedad de los entregables y otorgará al Cliente una licencia perpetua, no exclusiva e intransferible para uso interno.",
      force: "tres (3)",
      email: "legales@puerto-cobalto.example",
      disputes: "Si la negociación fracasa, la controversia se someterá a los tribunales ordinarios del domicilio del Cliente.",
    }),
  },
  {
    path: "legal/puerto-cobalto/anexo-sla.docx",
    body: `# Anexo A: acuerdo de nivel de servicio

Este anexo forma parte del contrato marco PC-2024-031 entre Lumbrera Sistemas Ficticia S.A. y Puerto Cobalto Ficticia S.R.L.

## A.1 Disponibilidad

El Proveedor garantiza una disponibilidad mensual del 99,0 % para la plataforma de integración portuaria.

## A.2 Tiempos de respuesta

| Severidad | Primera respuesta | Resolución objetivo |
|---|---|---|
| S1 | 15 minutos | 6 horas |
| S2 | 4 horas | 2 días hábiles |
| S3 | 2 días hábiles | 10 días hábiles |

## A.3 Penalidades

Por cada punto porcentual completo por debajo de la disponibilidad garantizada, el Cliente recibirá un crédito del 4 % sobre la factura mensual.

Los créditos por incumplimiento no podrán superar el 12 % de la factura mensual.

## A.4 Guardia portuaria

Durante el atraque de buques, el Proveedor mantendrá una guardia presencial de un técnico, coordinada con cuarenta y ocho (48) horas de anticipación.`,
  },
  {
    path: "legal/puerto-cobalto/contrato-licencia-software.pdf",
    layout: "columns",
    body: `# Contrato de licencia de software

Lumbrera Sistemas Ficticia S.A., en adelante «el Licenciante», otorga a Puerto Cobalto Ficticia S.R.L., en adelante «el Licenciatario», una licencia de uso del programa AmarreNet, sujeta a las siguientes condiciones.

## 1. Alcance de la licencia

El Licenciatario podrá instalar el programa en un máximo de cuarenta (40) estaciones de trabajo ubicadas en sus terminales portuarias. La licencia es no exclusiva, intransferible y limitada a sus operaciones internas.

## 2. Restricciones

El Licenciatario no podrá descompilar, modificar, sublicenciar ni distribuir el programa. Tampoco podrá utilizarlo para prestar servicios de procesamiento a terceros sin autorización escrita del Licenciante.

## 3. Copias de seguridad

Se permite realizar hasta dos (2) copias de seguridad del programa, que deberán conservar todos los avisos de propiedad intelectual.

## 4. Auditoría

El Licenciante podrá auditar el cumplimiento de esta licencia una vez por año, con un aviso previo de veinte (20) días hábiles. Si la auditoría revela instalaciones no autorizadas, el Licenciatario abonará las licencias faltantes con un recargo del 25 %.

## 5. Actualizaciones

La licencia incluye las actualizaciones menores publicadas durante su vigencia. Las versiones mayores se comercializarán por separado, con un descuento del 30 % para licenciatarios activos.

## 6. Garantía

El Licenciante garantiza que el programa funcionará sustancialmente conforme a su documentación durante ciento ochenta (180) días desde la entrega. La garantía no cubrirá fallas originadas en modificaciones realizadas por el Licenciatario ni en equipamiento incompatible.

## 7. Depósito del código fuente

El código fuente se depositará ante un tercero independiente. Se liberará al Licenciatario si el Licenciante cesa definitivamente sus actividades o abandona el mantenimiento durante más de noventa (90) días corridos.

## 8. Terminación

La licencia terminará automáticamente si el Licenciatario incumple las restricciones de la cláusula 2 y no corrige el incumplimiento dentro de los diez (10) días corridos posteriores a la notificación. Al terminar, deberá desinstalar todas las copias y certificarlo por escrito.`,
  },
  {
    path: "legal/puerto-cobalto/acuerdo-tratamiento-datos.pdf",
    body: `# Acuerdo de tratamiento de datos personales

Complementa el contrato marco PC-2024-031. Puerto Cobalto Ficticia S.R.L. actúa como responsable y Lumbrera Sistemas Ficticia S.A. como encargado del tratamiento.

## 1. Datos tratados

El encargado tratará datos de identificación y contacto de operarios, transportistas y visitantes de las terminales. No tratará datos biométricos ni de salud.

## 2. Instrucciones

El encargado tratará los datos únicamente según instrucciones documentadas del responsable y no los utilizará para fines propios.

## 3. Medidas de seguridad

- Cifrado de los datos en tránsito y en reposo.
- Autenticación de dos factores para el personal con acceso administrativo.
- Registro de accesos conservado durante doce (12) meses.
- Pruebas de restauración de copias de seguridad cada seis (6) meses.

## 4. Incidentes de seguridad

El encargado notificará al responsable todo incidente que afecte datos personales dentro de las treinta y seis (36) horas posteriores a su detección. La notificación indicará los datos afectados, las consecuencias probables y las medidas adoptadas.

## 5. Subencargados

El encargado informará con treinta (30) días corridos de anticipación la incorporación de cualquier subencargado. El responsable podrá oponerse por motivos fundados.

## 6. Ubicación de los datos

Los datos se alojarán exclusivamente en centros de datos ubicados en el país del responsable. Toda transferencia internacional requerirá autorización previa y escrita.

## 7. Finalización

Al terminar el servicio, el encargado eliminará los datos dentro de los sesenta (60) días corridos, incluidas las copias de seguridad.`,
  },
  {
    path: "legal/interno/politica-retencion-documental.md",
    body: `# Política de retención documental

Política interna de Lumbrera Sistemas Ficticia S.A. Versión 4, vigente desde el 1 de enero de 2026.

## Plazos de conservación

| Tipo de documento | Plazo | Área responsable |
|---|---|---|
| Contratos firmados | 10 años desde su terminación | Legales |
| Facturas | 7 años | Finanzas |
| Actas de reunión | 3 años | Área que las emite |
| Currículums no seleccionados | 6 meses | Personas |

## Suspensión de la eliminación

Ante un litigio, Legales podrá suspender la eliminación de documentos. La suspensión se mantiene hasta que Legales la levante por escrito.

## Eliminación

Los documentos en papel se destruyen con trituradora de corte cruzado. Los archivos digitales se eliminan también de las copias de seguridad en un máximo de 90 días.`,
  },
  {
    path: "legal/interno/contrato-arrendamiento-oficina.pdf",
    body: `# Contrato de arrendamiento de oficina

Entre Inmobiliaria Faro Ficticio S.A., en adelante «el Arrendador», y Lumbrera Sistemas Ficticia S.A., en adelante «el Arrendatario».

## 1. Inmueble

El Arrendador cede en uso la oficina 702 del edificio Mirador, con una superficie de 340 metros cuadrados y cuatro cocheras.

## 2. Plazo

El arrendamiento tendrá una duración de cinco (5) años, desde el 1 de julio de 2024 hasta el 30 de junio de 2029.

## 3. Precio

El alquiler mensual será de USD 6.200, pagadero por adelantado dentro de los primeros cinco (5) días de cada mes. Se actualizará cada doce (12) meses en un 3 %.

## 4. Depósito en garantía

El Arrendatario entrega un depósito de USD 12.400, que será devuelto dentro de los treinta (30) días corridos posteriores a la restitución del inmueble, previa deducción de los daños comprobados.

## 5. Gastos

Los servicios de electricidad, agua e internet estarán a cargo del Arrendatario. Las expensas extraordinarias estarán a cargo del Arrendador.

## 6. Obras

El Arrendatario podrá realizar mejoras no estructurales sin autorización. Las obras estructurales requerirán consentimiento escrito del Arrendador.

## 7. Resolución anticipada

El Arrendatario podrá resolver el contrato después de los primeros dieciocho (18) meses, con un preaviso de noventa (90) días corridos y el pago de un mes y medio de alquiler como indemnización.`,
  },
  {
    path: "legal/interno/politica-contratacion.docx",
    body: `# Política de contratación de proveedores

Política interna de Lumbrera Sistemas Ficticia S.A. para la compra de bienes y servicios.

## 1. Niveles de aprobación

| Importe | Aprobación requerida |
|---|---|
| Hasta USD 5.000 | Responsable del área |
| Entre USD 5.001 y USD 40.000 | Dirección de Finanzas |
| Más de USD 40.000 | Comité de Compras |

## 2. Cotizaciones

Las compras superiores a USD 5.000 requieren al menos tres cotizaciones comparables. Legales podrá eximir de este requisito cuando exista un proveedor único y la justificación conste por escrito.

## 3. Conflictos de interés

Ningún empleado participará en la selección de un proveedor con el que tenga vínculos familiares o económicos.

## 4. Evaluación anual

Los proveedores críticos se evaluarán cada año. Dos evaluaciones insatisfactorias consecutivas impedirán renovar el contrato.`,
  },
  {
    path: "legal/nebula/recibo-escaneado.pdf",
    unreadable: "no_text",
    body: `# Recibo de pago 0087

${unreadableNote}

Nébula Andina Ficticia S.A. abonó USD 18.350 el 9 de abril de 2026 mediante transferencia bancaria, en concepto de la factura 2026-0112.`,
  },
  {
    path: "legal/interno/anexo-protegido.pdf",
    unreadable: "encrypted",
    body: `# Anexo salarial

${unreadableNote}

Este archivo está protegido con contraseña para probar que la indexación continúa sin detenerse.`,
  },
];
