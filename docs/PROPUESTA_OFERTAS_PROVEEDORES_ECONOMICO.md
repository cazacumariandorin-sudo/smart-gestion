# Propuesta de integración: ofertas de proveedores

## Objetivo

Integrar en el módulo Económico las ofertas recibidas de proveedores de materiales como fuente controlada de:

- proveedores y fabricantes;
- materiales y referencias;
- precios netos normalizados;
- validez comercial;
- comparación entre ofertas;
- selección para pedidos;
- trazabilidad hasta el documento de origen.

Una oferta nunca debe considerarse automáticamente una compra ni actualizar el histórico real de precios pagados sin una validación explícita.

## Estado actual del repositorio

Ya existen las piezas principales:

- `MaterialCatalog`: catálogo maestro con referencia, fabricante, unidad y precio.
- `MaterialDocumentoOrigen`: documento comercial unificado con proveedor, obra y archivo.
- `MaterialPrecioHistorico`: histórico real de precios y variaciones.
- `LineaFactura`: líneas vinculadas a documentos y materiales.
- `Orders`: pedidos con proveedor, obra, estado, importe y líneas.
- OCR de materiales: extracción de factura, albarán, ticket y proforma.
- `MaterialsOcrDialog`: revisión humana antes del guardado.

La principal brecha es semántica: el flujo actual guarda documentos y líneas directamente como materiales y precios históricos, sin distinguir oferta, factura o albarán en un estado comercial completo.

## Diseño recomendado

### 1. Entidades nuevas

Crear `OfertaProveedor` con estos campos:

- `codigo_oferta`
- `numero_documento`
- `proveedor_nombre`
- `proveedor_nif`
- `obra_id`
- `obra_name`
- `documento_origen_id`
- `archivo_url`
- `fecha_oferta`
- `valido_hasta`
- `plazo_entrega_dias`
- `condiciones_pago`
- `gastos_envio`
- `moneda`
- `subtotal`
- `descuento_total`
- `iva_total`
- `importe_total`
- `estado`: `borrador`, `pendiente_revision`, `validada`, `rechazada`, `seleccionada`, `vencida`, `anulada`
- `notas`
- `created_by`, `updated_by`, `created_date`, `updated_date`

Crear `OfertaProveedorLinea`:

- `oferta_id`
- `linea_ocr_raw`
- `descripcion`
- `material_id`
- `referencia`
- `fabricante_id`
- `fabricante_name`
- `cantidad`
- `unidad_oferta`
- `unidad_base`
- `factor_conversion`
- `pvp`
- `descuento_pct`
- `iva_pct`
- `precio_unitario_bruto`
- `precio_unitario_neto`
- `importe_neto`
- `plazo_entrega_dias`
- `disponible`
- `estado_matching`: `pendiente`, `coincidencia_exacta`, `propuesta`, `confirmado`, `nuevo_material`
- `confianza`
- `observaciones`
- `seleccionada`

### 2. Estados de documento

Ampliar el uso de `MaterialDocumentoOrigen.tipo` con:

- `oferta_proveedor`

Mantener compatibles los valores existentes: `proforma`, `presupuesto`, `pedido`, `factura`, `albaran` y `ticket`.

Regla: una proforma puede ser visualizada como oferta comercial solo después de revisión humana y creación de `OfertaProveedor`.

### 3. Separación de estados económicos

El flujo debe distinguir:

| Documento | Función | ¿Actualiza precio vigente? |
|---|---|---|
| Oferta/proforma | Referencia comercial futura | No |
| Pedido | Compromiso emitido | No automáticamente |
| Albarán | Recepción/acuerdo parcial | No |
| Factura | Precio realmente pagado | Sí, mediante validación |

`MaterialPrecioHistorico` debe continuar representando precios ejecutados o confirmados, no ofertas abiertas. Las ofertas pueden compararse contra el histórico, pero no contaminarlo automáticamente.

### 4. Flujo funcional

1. El usuario carga una oferta desde Económico o desde la vista OCR.
2. Se extraen los datos en modo borrador.
3. Se revisan proveedor, validez, líneas, unidad, descuento, IVA y fabricante.
4. Cada línea se intenta emparejar con `MaterialCatalog` por:
   - fabricante + referencia exacta;
   - código legacy `code`;
   - coincidencia normalizada de descripción;
   - coincidencia manual por el usuario.
5. Las líneas nuevas pueden crear una propuesta de material, pero no deben crear ni modificar el catálogo hasta confirmación.
6. Una vez validada, la oferta queda disponible para comparación y selección.
7. Desde una oferta o desde varias ofertas equivalentes, el usuario crea un pedido.
8. El pedido conserva `oferta_id`, `oferta_linea_id`, proveedor, precio y documento de origen.
9. Cuando exista factura, el OCR de factura alimenta `MaterialPrecioHistorico` y actualiza el snapshot del catálogo mediante backend validado.

### 5. Nueva vista Económico

Añadir una ruta protegida:

- `/ofertas-proveedores`

Acceso recomendado:

- `admin`
- `propietario`
- `gerencia`
- `administracion`
- `director_comercial`
- `jefe_obra` solo para consulta y selección de ofertas de sus obras
- `ingeniero` solo para consulta técnica y comparación

No exponer la aprobación económica a roles operativos.

Añadir al hub Económico:

- etiqueta: `Ofertas proveedores`
- módulo: `ofertas-proveedores`
- ruta: `/ofertas-proveedores`

También puede aparecer como pestaña dentro de Económico o Pedidos.

### 6. Funcionalidad de la vista

#### Cabecera

- contador de ofertas vigentes;
- ofertas pendientes de revisión;
- ofertas próximas a vencer;
- ofertas vencidas;
- filtro por obra, proveedor y estado.

#### Comparador

Por material o referencia normalizada:

- proveedor;
- fecha de oferta;
- validez;
- precio PVP;
- descuento;
- precio neto;
- IVA;
- unidad;
- coste por unidad base;
- diferencia frente al precio anterior;
- ahorro frente a la oferta más cara;
- plazo de entrega;
- estado de disponibilidad.

#### Acciones

- revisar líneas;
- confirmar material;
- rechazar oferta;
- marcar como seleccionada;
- crear pedido;
- vincular con una obra;
- abrir el documento original;
- descargar/exportar comparación.

### 7. Integración con pedidos

Ampliar `Order`:

- `oferta_id`
- `oferta_numero`
- `documento_origen_id`
- `proveedor_nif`
- `condiciones_pago`
- `plazo_entrega_dias`
- `fecha_validez_oferta`

Ampliar cada línea de `Order.items`:

- `material_id`
- `oferta_id`
- `oferta_linea_id`
- `referencia`
- `fabricante_id`
- `precio_oferta`
- `precio_confirmado`
- `descuento_pct`
- `iva_pct`
- `importe_neto`

El pedido debe mostrar el precio seleccionado por defecto, pero la modificación debe registrarse como excepción y quedar visible en auditoría.

### 8. Normalización de unidades

Toda comparación de precios debe calcular un precio normalizado:

```text
precio_por_unidad_base =
  precio_unitario_neto / factor_conversion
```

Ejemplos:

- caja de 10 unidades: factor 10;
- rollo de 50 m: factor 50;
- caja de 24 kg: factor 24;
- unidad sin conversión: factor 1.

Se debe guardar tanto `unidad_oferta` como `unidad_base` para evitar comparaciones incorrectas.

### 9. Protección de concurrencia y duplicados

Antes de guardar una oferta:

- calcular hash del archivo;
- rechazar o marcar duplicados por proveedor + número + revisión;
- comprobar si ya existe `documento_origen_id`;
- impedir dos ofertas activas idénticas;
- mantener la extracción original sin sobrescribirla.

### 10. Auditoría

Cada cambio debe conservar:

- usuario;
- fecha/hora;
- estado anterior;
- estado nuevo;
- precio anterior;
- precio nuevo;
- motivo;
- documento original;
- versión OCR;
- confianza de la extracción.

No permitir que el catálogo cambie directamente desde el formulario de selección de oferta.

## Implementación técnica

### Fase 1 — Modelo

- Crear entidades `OfertaProveedor` y `OfertaProveedorLinea`.
- Añadir RLS apropiada.
- Añadir módulo `ofertas-proveedores`.
- Añadir ruta y navegación.

### Fase 2 — OCR y revisión

- Reutilizar `ocrDocumentoMateriales` para proformas/ofertas.
- Crear `guardarOfertaProveedor` separado de `guardarMaterialesOcr`.
- Evitar que las ofertas actualicen `MaterialCatalog` o `MaterialPrecioHistorico`.
- Añadir revisión de datos generales y líneas.

### Fase 3 — Matching

- Emparejar por fabricante + referencia.
- Emparejar por código legacy.
- Emparejar por descripción normalizada.
- Permitir vínculo manual.
- Permitir alta controlada de materiales nuevos.

### Fase 4 — Comparador

- Crear vista por material/referencia.
- Mostrar vigencia y vencimiento.
- Calcular precio por unidad base.
- Comparar con último precio histórico válido.
- Mostrar ahorro y desviación.

### Fase 5 — Pedidos

- Añadir campos de trazabilidad a `Order`.
- Crear pedido desde una oferta seleccionada.
- Conservar vínculo oferta-línea-pedido.
- Bloquear selección si la oferta está vencida o rechazada.

### Fase 6 — Compra real

- Mantener la actualización del histórico solo para facturas validadas.
- Conciliar factura/albarán/pedido.
- Actualizar snapshot de catálogo con backend.
- Registrar discrepancias de precio y cantidad.

## Matriz de permisos inicial

| Acción | admin | propietario | gerencia | administracion | director_comercial | jefe_obra | ingeniero |
|---|---|---|---|---|---|---|---|
| Ver ofertas | Sí | Sí | Sí | Sí | Sí | Propias obras | Propios proyectos |
| Crear/revisar | Sí | Sí | Sí | Sí | Sí | Limitado | Limitado |
| Aprobar | Sí | Sí | Sí | Sí | Según política | No | No |
| Seleccionar oferta | Sí | Sí | Sí | Sí | Sí | Sí | Recomendación |
| Crear pedido | Sí | Sí | Sí | Sí | Sí | Sí | No |
| Modificar histórico | Sí | Sí | Sí | Backend | No | No | No |

## Pruebas mínimas

- OCR de proforma sin líneas: no crear oferta de forma silenciosa.
- Oferta vencida: no puede convertirse en pedido.
- Dos proveedores: comparación por unidad normalizada.
- Caja de 10 frente a unidad: la comparación usa factor de conversión.
- Referencia existente: matching exacto sin duplicar material.
- Referencia nueva: propuesta de material pendiente.
- Factura: actualiza histórico solo después de validación.
- Oferta rechazada: no participa en comparador activo.
- Pedido creado desde oferta: conserva enlaces de trazabilidad.
- Permisos: operario no lee ni modifica precios sensibles.

## Criterios de aceptación

- Toda oferta tiene documento de origen y estado comercial.
- Ninguna oferta cambia automáticamente el catálogo.
- Ninguna oferta cambia automáticamente el histórico de precios reales.
- Todas las líneas pueden vincularse a material existente o quedar pendientes de revisión.
- El pedido conserva el origen de cada precio seleccionado.
- Se puede comparar el coste por unidad base entre proveedores.
- Las ofertas vencidas quedan inactivas y visibles como tales.
- Los cambios tienen trazabilidad y permisos definidos.

## Trabajo fuera de alcance inicial

- Integración con ERPs externos.
- Envío automático de pedidos por email.
- Importación bancaria de pagos.
- Previsión de inflación por categoría.
- Evaluación automática de riesgo del proveedor.
- Gestión contractual avanzada.

## Próximo cambio de código

El primer incremento debe limitarse a:

1. entidad `OfertaProveedor`;
2. entidad `OfertaProveedorLinea`;
3. ruta `/ofertas-proveedores`;
4. listado básico de ofertas;
5. guardado separado de ofertas;
6. creación de pedido desde una línea seleccionada.

El histórico real y la actualización del catálogo deben mantenerse como operación separada hasta completar la conciliación con factura.
