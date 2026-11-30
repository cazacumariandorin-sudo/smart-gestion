# Propuesta: visor PDF integrado en SMART-GESTION

**Estado:** propuesta para implementación futura — **no implementada**
**Ámbito:** Nóminas, Manuales, Planos, Presupuestos y Facturas
**Fecha:** 2026-11-30
**Documento:** funcional + técnico (alcance, arquitectura, fases y criterios de aceptación)

---

## 1. Resumen ejecutivo

Hoy los documentos de la plataforma se abren de tres maneras distintas: en una **pestaña nueva** (`window.open` con URL firmada), con un **`<iframe>`** que delega en el visor nativo del navegador, o mediante **visores externos de terceros** (Google Docs Viewer, Office Online). Cada una tiene problemas concretos:

- En **móvil**, abrir una pestaña nueva saca al usuario de la app, pierde el contexto (filtros, obra, periodo) y muchas veces acaba en una descarga en lugar de una lectura.
- El `<iframe>` nativo **no funciona de forma fiable en móvil**: Android suele descargar el PDF y iOS lo muestra en un visor superpuesto sin control de la app.
- Los visores externos **envían la URL del documento a un tercero** y dependen de que el archivo sea públicamente accesible, algo incompatible con documentación sensible (nóminas, facturas, contratos).
- Bajo **cobertura limitada**, ninguna de las tres opciones da información útil: no hay progreso, no se puede cancelar, no se puede reintentar sin repetir todo el flujo.

La propuesta es construir **un visor propio, integrado en la interfaz, sin ventanas emergentes ni terceros**, apoyado en **PDF.js**, que ya está instalado y en uso parcial en la app. Se implanta primero en **Nóminas**, después en **Manuales y Planos**, y por último en **Presupuestos y Facturas**, con un componente común reutilizable.

> **Aclaración importante sobre baja cobertura:** un visor propio mejora mucho la experiencia en red lenta (progreso real, cancelar, reintentar, no salir de la app, no descargar el archivo dos veces), pero **no elimina la necesidad de descargar el documento**. La lectura sin conexión es un problema distinto y se trata en la sección 7, con límites explícitos y sin asumir que se resuelve solo con PDF.js.

---

## 2. Situación actual (punto de partida real)

### 2.1 PDF.js ya está en el proyecto

| Elemento | Ubicación | Estado |
|---|---|---|
| Carga moderna de PDF.js (build `legacy`, worker empaquetado con `?url`, import dinámico) | `src/lib/pdfPreview.js` | En uso |
| Render de la primera página como miniatura JPEG con caché en memoria | `src/lib/pdfPreview.js` → `renderPdfPrimeraPagina()` | En uso (tarjetas de gastos) |
| Componente de miniatura PDF con **otro** cargador (worker desde CDN `cdnjs`) | `src/components/ui/PdfThumbnail.jsx` | En uso |
| Dependencia | `pdfjs-dist@4.2.67` | Instalada |

**Observación:** existen **dos cargadores distintos** de PDF.js. El de `pdfPreview.js` es el correcto (worker local, sin CDN, compatible con el objetivo de compilación). El de `PdfThumbnail.jsx` depende de un CDN externo y duplica configuración. La implementación debe **unificar en `pdfPreview.js`** y hacer que `PdfThumbnail` lo consuma.

### 2.2 Cómo se abren hoy los documentos, por módulo

| Módulo | Fichero | Cómo se abre hoy | Problema |
|---|---|---|---|
| **Nóminas — justificantes de pago** | `src/components/nominas/JustificantesPagoDialog.jsx` | `CreateFileSignedUrl` (1 h) + `window.open` | Sale de la app; en móvil puede descargar |
| **Nóminas — documentos de la nómina** | flujo `procesarNominas` / `Nomina` | Enlaces a `file_uri` firmados | Mismo patrón |
| **Manuales** | `src/pages/Manuales.jsx` | `<a href target="_blank">` y `download` | Pestaña nueva, sin visor |
| **Planos** | `src/pages/Drawings.jsx` → `FileViewer` | `<iframe src>` para PDF; Office Online para Word/Excel | Iframe poco fiable en móvil; terceros |
| **Presupuestos — documento de origen** | `src/components/presupuestos/DocumentoOrigenViewer.jsx` | `docs.google.com/viewer?url=…&embedded=true` | Depende de un tercero y de URL accesible |
| **Presupuestos — PDF generado** | `src/lib/presupuestoPdfDescarga.js` | Descarga (jsPDF) | No hay previsualización antes de descargar |
| **Facturas** | `src/pages/FacturasBorrador.jsx`, `FacturaBorradorForm.jsx` | Descarga / enlaces | Sin visor integrado |
| **Contabilidad / gastos** | `Retencion111Panel`, `NotasCerradasPanel`, `FotoGastoCard`, `CicloCard` | `window.open` de URL firmada o pública | Mismo patrón |
| **Flota — documentos** | `src/components/flota/VehiculoDocumentos.jsx` | `window.open` | Mismo patrón |

**Conclusión:** no hay un visor común. Hay 6–8 implementaciones ad hoc, con dos visores de terceros y una dependencia de CDN.

---

## 3. Alcance

### 3.1 Dentro del alcance

1. Un **visor PDF integrado reutilizable** (componente + hook + capa de resolución de URLs) que se muestra **dentro de la pantalla actual**, sin `window.open`, sin `<iframe>` nativo y sin visores de terceros.
2. **Navegación**: página anterior/siguiente, salto a página, indicador `N de M`.
3. **Zoom**: ajustar al ancho, zoom +/−, y en móvil gesto de pinza cuando el navegador lo permita.
4. **Estados claros**: cargando (con progreso cuando se pueda medir), error con reintento, documento protegido, documento no disponible.
5. **Cancelar la carga** en cualquier momento y liberar recursos.
6. **Volver al origen** conservando el contexto (listado, filtros, scroll, pestaña activa).
7. Integración **progresiva por módulos**: Nóminas → Manuales y Planos → Presupuestos y Facturas.
8. **Móvil primero** en la experiencia: pantalla completa dentro de la app, objetivos táctiles ≥ 44 px, sin zoom automático de iOS, respetando `safe-area-inset`.
9. **Estrategia de red lenta** documentada e implementada en la primera fase: progreso, cancelación, reintento, caché de la sesión, evitar descargas duplicadas.
10. **Análisis y diseño** de la consulta sin conexión (sección 7), con límites y condiciones de privacidad explícitas — diseñada, no necesariamente entregada en la fase 1.

### 3.2 Fuera del alcance

- Edición o anotación de PDF.
- Firma electrónica dentro del visor (existe `FirmaDigital` como flujo aparte).
- Conversión de documentos (Word/Excel/DXF) a PDF. En Word/Excel se mantiene el comportamiento actual, revisando solo el punto de terceros (ver riesgos).
- OCR desde el visor (los flujos OCR actuales no cambian).
- Visor de imágenes o vídeo (ya existen `ImageLightbox` y galerías).
- Sincronización con Google Drive / OneDrive desde el visor.
- Persistencia offline de documentos sensibles **sin** la revisión de privacidad descrita en 7.4.

---

## 4. Experiencia propuesta (funcional)

### 4.1 Principio

El documento se abre **en el sitio**, como una vista más de la app: la cabecera indica qué documento es y de dónde viene; el cuerpo es el PDF; el pie o la barra lateral concentra página, zoom y acciones. Cerrar devuelve exactamente al punto de partida.

### 4.2 Estructura de la vista

```
┌──────────────────────────────────────────────────────────────┐
│  [←]  Nómina · Noviembre 2026 · J. Pérez        [⋯]  [⤓] [✕] │  cabecera
├──────────────────────────────────────────────────────────────┤
│                                                              │
│                      (página del PDF)                        │
│                                                              │
├──────────────────────────────────────────────────────────────┤
│   ‹   Página 2 de 4   ›      −  120 %  +   Ajustar ancho      │  barra
└──────────────────────────────────────────────────────────────┘
```

- **Escritorio:** la vista ocupa el área de contenido; en presupuestos y facturas puede mostrarse en dos columnas (documento + datos del registro).
- **Móvil:** pantalla completa dentro de la app, cabecera compacta y barra inferior con página/zoom; respeta `safe-area-inset-bottom` y no dispara el zoom automático de iOS (ya hay regla global de 16 px en `index.css`).

### 4.3 Comportamientos

| Situación | Comportamiento esperado |
|---|---|
| Documento privado (`file_uri`) | Se firma al abrir (`CreateFileSignedUrl`, `expires_in` ≥ 3600) y se usa inmediatamente; **nunca se guarda la URL firmada** |
| Documento público (URL https) | Se usa tal cual |
| Carga lenta | Barra de progreso si el tamaño se conoce; si no, indicador indeterminado + «Seguir cargando» |
| Usuario cancela | Se aborta la petición, se libera el documento y se vuelve al origen |
| Error de red | Mensaje claro + **Reintentar** sin volver a navegar |
| PDF protegido con contraseña | Aviso «Documento protegido» y campo opcional de contraseña (sin persistirla) |
| PDF corrupto o no disponible | «No se pudo abrir el documento» + Descargar como alternativa |
| Documento enorme (> 300 páginas o > 40 MB) | Aviso previo y apertura por páginas; nunca renderizar todo de golpe |
| Sin permiso | El visor no se abre: la comprobación de acceso ocurre **antes**, en el módulo |

### 4.4 Flujos a validar de punta a punta

1. **Nóminas:** desde la ficha de un trabajador, abrir «Justificantes de pago» → abrir un justificante → leerlo, cambiar de página, hacer zoom → cerrar → volver al diálogo con el mismo estado.
2. **Manuales:** desde el listado filtrado por fabricante, abrir un manual → leerlo → volver al listado **con el filtro aplicado**.
3. **Planos:** abrir un plano PDF de una obra → ampliar → cerrar → volver a la ficha de la obra.
4. **Presupuestos:** abrir el PDF de un presupuesto y el documento de origen → alternar entre ambos → volver al listado.
5. **Facturas:** previsualizar un borrador antes de descargar → volver al listado sin perder el filtro de estado.
6. **Red lenta simulada:** abrir un documento con red limitada → ver progreso → cancelar → reintentar con éxito.

---

## 5. Arquitectura técnica

### 5.1 Piezas

```
src/lib/pdfDocumento.js        ← NUEVO: carga y cachea el documento (pdf.js), cancelable
src/lib/pdfPreview.js          ← AMPLIAR: único punto de carga de PDF.js (+ worker)
src/hooks/usePdfDocument.js    ← NUEVO: estado del documento (cargando/error/páginas)
src/components/pdf/PdfViewer.jsx        ← NUEVO: visor completo (cabecera + lienzo + barra)
src/components/pdf/PdfPage.jsx          ← NUEVO: render de una página en canvas
src/components/pdf/PdfToolbar.jsx       ← NUEVO: página, zoom, ajustar ancho
src/components/pdf/PdfViewerRoute.jsx   ← NUEVO (opcional): vista de pantalla completa por ruta
src/components/pdf/useDocumentoUrl.js   ← NUEVO: resuelve file_uri → URL firmada (o URL pública)
```

### 5.2 Responsabilidades

**`pdfPreview.js` (ampliado, no reescrito)**
- Mantiene la carga única de PDF.js (`legacy/build` + `?url`).
- Añade `abrirDocumento(fuente, { onProgress, signal })` y `renderPagina(pdf, numero, { escala, canvas })`.
- Exporta `liberarDocumento(pdf)` (`pdf.destroy()`) para liberar memoria.
- `PdfThumbnail.jsx` pasa a usarlo y **deja de cargar el worker desde CDN**.

**`useDocumentoUrl`**
- Recibe `{ file_uri | url }`.
- Si es pública → la devuelve. Si es privada → `CreateFileSignedUrl({ file_uri, expires_in: 3600 })`.
- Devuelve `{ url, cargando, error }`. **No** persiste la URL firmada en entidades ni en almacenamiento.

**`usePdfDocument`**
- Abre el documento con `AbortController`; expone `{ pdf, numPaginas, cargando, progreso, error, cancelar, reintentar }`.
- Guarda una caché **en memoria** por URL (no en disco) con tamaño máximo (p. ej. 3 documentos) para que reabrir el mismo PDF no vuelva a descargarlo en la misma sesión.

**`PdfViewer`**
- Props mínimas: `{ titulo, subtitulo, file_uri | url, onClose, acciones? }`.
- Renderiza solo las páginas visibles (o la página actual en móvil) para no consumir memoria.
- Reutiliza tokens de diseño (`bg-card`, `border-border`, `text-muted-foreground`) — sin colores fijos.

### 5.3 Decisiones técnicas clave

| Decisión | Elección | Motivo |
|---|---|---|
| Motor | PDF.js 4.2.67 (ya instalado) | Sin dependencias nuevas; canvas propio |
| Carga | `import()` dinámico | No engorda el bundle inicial |
| Worker | Local (`?url`), build `legacy` | Sin CDN externo; compatible con el objetivo de compilación |
| Render | Canvas por página, bajo demanda | Memoria controlada en móvil |
| Zoom | Re-render con nueva escala (no `CSS transform`) | Texto nítido en planos y nóminas |
| Cancelación | `AbortController` + `pdf.destroy()` | Evita peticiones y canvas huérfanos |
| Presentación | Vista en la app, no modal flotante ni pestaña | Requisito del usuario: «sin ventanas emergentes» |
| Terceros | Ninguno para PDF | Privacidad de nóminas y facturas |

### 5.4 Integración por módulos

**Fase 1 — Nóminas (prioridad)**
- `JustificantesPagoDialog`: sustituir `window.open(signed_url)` por `PdfViewer` (o vista) con el justificante.
- Documentos de la nómina (`Nomina`, `JustificanteNomina`): mismo visor.
- Motivo de prioridad: son los documentos más consultados por la plantilla, los más sensibles y los que peor se comportan en móvil.

**Fase 2 — Manuales y Planos**
- `Manuales.jsx`: botón «Ver» abre `PdfViewer` en lugar de `target="_blank"`.
- `Drawings.jsx` → `FileViewer`: PDF pasa de `<iframe>` a `PdfViewer`. Word/Excel se mantiene como está en esta fase (ver riesgos 8.3).
- Valor añadido en planos: zoom real y navegación por páginas, clave en planos de varias hojas.

**Fase 3 — Presupuestos y Facturas**
- `DocumentoOrigenViewer`: PDF deja de ir a `docs.google.com/viewer` y usa `PdfViewer` (elimina el tercero en el caso más habitual).
- Presupuestos: previsualización del PDF generado antes de descargar.
- Facturas: previsualización del borrador y del PDF final.
- Requiere revisar `presupuestoPdf.js` / `presupuestoPdfDescarga.js` para generar un `Blob` reutilizable por el visor sin descargar dos veces.

**Fase 4 — Extensión opcional**
- Contabilidad (`Retencion111Panel`, `NotasCerradasPanel`), gastos (`FotoGastoCard`, `CicloCard`) y flota (`VehiculoDocumentos`) adoptan el mismo visor, eliminando los `window.open` restantes.

---

## 6. Rendimiento en móvil

Riesgos reales y mitigaciones:

| Riesgo | Mitigación |
|---|---|
| PDF de muchas páginas agota memoria | Render por página visible; `destroy()` al cerrar; límite de canvas cacheado |
| Re-render por zoom costoso | Re-render solo de la página actual; `requestAnimationFrame` y debounce del zoom |
| Documento grande en 3G/4G mala | Progreso, cancelar, reintento; no descargar dos veces (caché de sesión) |
| Bloqueo del hilo principal | Render en el worker de PDF.js; UI siempre responsive |
| Rotación de pantalla | Recálculo de escala al cambiar de orientación, sin recargar el documento |
| Canvas gigante en planos | Escala máxima por dispositivo (`devicePixelRatio` acotado) |

---

## 7. Cobertura limitada y consulta sin conexión

### 7.1 Qué mejora realmente un visor propio con red mala

- Se sabe **cuánto falta** (progreso) y se puede **cancelar**.
- Se puede **reintentar** sin repetir la navegación.
- El documento **no se descarga dos veces** (caché de sesión en memoria).
- No se sale de la app ni se pierde el contexto.
- Se puede ofrecer **«Descargar para consultar después»** como acción explícita del usuario.

### 7.2 Qué **no** resuelve

Un visor no elimina la descarga del archivo. Si el PDF no está en el dispositivo, con red mala o nula no se puede mostrar. Presentarlo como «modo offline» sería engañoso.

### 7.3 Diseño de consulta sin conexión (propuesta, con condiciones)

Solo para documentos que el usuario **marque explícitamente** («Guardar en el dispositivo»), nunca de forma automática y nunca para todos los documentos.

- **Almacenamiento:** Cache Storage (o IndexedDB) en el navegador del usuario, gestionado por la app.
- **Límite:** cupo configurable (p. ej. 200 MB o 20 documentos) con indicador de uso y borrado individual.
- **Qué se guarda:** el archivo PDF completo, con metadatos mínimos (`titulo`, `origen`, `fecha`, `tipo`).
- **Qué **no** se guarda:** URLs firmadas, tokens, credenciales.
- **Invalidación:** al cambiar el documento en origen (nueva versión del presupuesto o nómina), la copia local se marca como obsoleta y se vuelve a pedir conexión.
- **Caducidad:** por defecto, borrado automático a los 30 días.
- **Cierre de sesión:** al cerrar sesión se purga todo lo guardado, salvo que se defina lo contrario con criterio de privacidad.
- **Dispositivos compartidos:** advertencia explícita antes de guardar documentos personales.

### 7.4 Condición de privacidad (bloqueante)

Nóminas, contratos y facturas son **datos personales y económicos**. Antes de implementar cualquier persistencia local:

1. Revisar si la política de privacidad de la plataforma cubre almacenamiento en el dispositivo del trabajador.
2. Definir si se cifra en reposo (y con qué clave, y qué ocurre si se pierde).
3. Definir qué roles pueden guardar qué (p. ej. un trabajador sus nóminas; nunca las de otro).
4. Definir la política de borrado y su comprobación.

**Sin esta revisión, la fase 1 no incluye persistencia local:** solo caché en memoria durante la sesión. Guardar en disco queda como fase posterior y condicionada.

### 7.5 Recomendación

Separar dos entregas:
- **7.5.a — «Buena experiencia con red mala»** (fase 1): progreso, cancelar, reintentar, caché de sesión. Beneficio inmediato, riesgo bajo.
- **7.5.b — «Consulta sin conexión»** (fase posterior): requiere la revisión 7.4 y un diseño de almacenamiento propio. No debe prometerse como parte del visor.

---

## 8. Seguridad, permisos y riesgos

### 8.1 Seguridad

- El visor **no amplía permisos**: la autorización ya la resuelven las reglas RLS de cada entidad y el módulo que abre el documento. Si el usuario no puede leer el registro, no llega al visor.
- Los ficheros privados se sirven **siempre** con URL firmada de corta duración, generada al abrir.
- **Nunca** se almacena una URL firmada en entidades, `localStorage` ni logs.
- No se envían documentos a visores de terceros en los módulos incluidos (nóminas, manuales, planos, presupuestos, facturas).
- El acceso a documentación sensible ya se registra con `DatosSensiblesAccessLog`; el visor debe **emitir el mismo tipo de registro** cuando se consulte un documento protegido.

### 8.2 Riesgos

| Riesgo | Impacto | Mitigación |
|---|---|---|
| PDF muy grandes en móvil | Cuelgues, memoria | Render por página, límites, aviso previo |
| PDFs con fuentes/escaneos pesados | Render lento | Escala adaptativa, indicador de progreso |
| Documentos protegidos por contraseña | No se abren | Estado explícito + petición de contraseña no persistida |
| CORS con URLs públicas externas | Fallo silencioso | Validar origen; si falla, ofrecer descarga |
| Duplicar lógica PDF.js (ya ocurre) | Inconsistencia | Unificar en `pdfPreview.js` y eliminar el cargador CDN |
| Word/Excel siguen en terceros | Privacidad parcial | Documentar; fase posterior para visor propio o conversión |
| Persistencia local mal diseñada | Fuga de datos personales | Bloqueo por 7.4 |

### 8.3 Nota sobre Word/Excel

`Drawings.jsx` y `DocumentoOrigenViewer.jsx` usan visores de terceros para Word/Excel. En esta propuesta **no se cambian** para no ampliar el alcance; se dejan documentados como deuda con dos salidas posibles: (a) convertir a PDF en el servidor al subir, (b) mantener el visor externo solo para formatos ofimáticos no sensibles. Decisión pendiente.

---

## 9. Plan de implementación por fases

| Fase | Entregable | Módulos | Dependencias | Esfuerzo relativo |
|---|---|---|---|---|
| **0** | Unificación de PDF.js en `pdfPreview.js`; `PdfThumbnail` sin CDN | Transversal | — | Bajo |
| **1** | `PdfViewer` + `usePdfDocument` + `useDocumentoUrl`; integración en Nóminas; estados de red | Nóminas | Fase 0 | Medio-alto |
| **2** | Integración en Manuales y Planos; retirada del `<iframe>` en PDF | Manuales, Planos | Fase 1 | Medio |
| **3** | Presupuestos y Facturas; retirada de Google Viewer en PDF; previsualización antes de descargar | Presupuestos, Facturas | Fase 1 | Medio |
| **4** | Extensión a contabilidad, gastos y flota (eliminar `window.open` restantes) | Varios | Fase 1 | Bajo-medio |
| **5** | Consulta sin conexión con revisión de privacidad (7.4) | Nóminas primero | Fase 1 + decisión de privacidad | Alto |

Cada fase es **independiente y reversible**: si una integración no convence, se vuelve al comportamiento anterior en ese módulo sin afectar a los demás.

---

## 10. Pruebas y criterios de aceptación

### 10.1 Criterios funcionales (medibles)

1. Abrir un PDF desde Nóminas **no abre ninguna pestaña ni ventana nueva** (verificable: no hay llamadas a `window.open` en el flujo).
2. El usuario puede avanzar y retroceder de página y el indicador `N de M` coincide siempre con el documento real.
3. El zoom responde en < 300 ms por paso en un móvil de gama media y el texto sigue legible.
4. Cancelar durante la carga detiene la petición y libera memoria (sin canvas residuales).
5. Un error de red muestra «Reintentar» y el reintento funciona sin salir de la vista.
6. Al cerrar el visor se recupera el contexto de origen: filtros, pestaña y scroll del listado.
7. Ningún módulo incluido envía el documento a `docs.google.com` ni a `view.officeapps.live.com` para PDF.
8. La URL firmada no aparece en `localStorage`, `sessionStorage` ni en entidades.

### 10.2 Criterios de rendimiento

1. Un PDF de 4 páginas abre en < 2 s en 4G y < 4 s en 3G simulada.
2. Un PDF de 40 páginas no bloquea la interfaz y no supera 250 MB de memoria en móvil de gama media.
3. Cambiar de página en un PDF de 20 páginas tarda < 500 ms en móvil.
4. El bundle inicial no aumenta (PDF.js sigue en carga dinámica).

### 10.3 Criterios de accesibilidad y móvil

1. Todos los controles táctiles ≥ 44×44 px.
2. Navegación por teclado en escritorio: flechas para página, `+`/`−` para zoom, `Esc` para cerrar.
3. Sin zoom automático al enfocar campos (regla de 16 px ya vigente).
4. Contraste conforme a los tokens existentes (`text-foreground` sobre `bg-card`).

### 10.4 Pruebas de red

- 4G, 3G rápida y 3G lenta simuladas.
- Corte de red a mitad de carga → error + reintento correcto.
- Vuelta de red tras cancelar → nueva carga limpia.

### 10.5 Pruebas de seguridad

- Usuario sin permiso al registro no accede al visor.
- Usuario de otra empresa no puede abrir un documento de otra empresa.
- Caducidad de la URL firmada: el visor sigue funcionando durante la sesión y falla de forma controlada si caduca.

---

## 11. Métricas de éxito (posteriores a la implantación)

- Reducción del número de aperturas en pestaña nueva para documentos.
- Reducción de descargas duplicadas del mismo documento.
- Aumento de consultas de nóminas desde móvil sin salir de la app.
- Reducción de incidencias «no se abre el documento» en móvil.
- Tiempo medio hasta la primera página visible en red lenta.

---

## 12. Decisiones pendientes

1. **Persistencia local** de documentos: ¿se aprueba la revisión de privacidad de 7.4? Sin ella, no hay modo sin conexión.
2. **Word/Excel**: ¿convertir a PDF al subir, o mantener visor externo solo para formatos no sensibles?
3. **Alcance de la fase 3**: ¿se incluye también la previsualización del PDF generado o solo el documento de origen?
4. **Pantalla completa**: ¿vista por ruta (`/documento/:id`) para poder enlazar un documento concreto, o solo vista embebida en cada módulo?
5. **Registro de acceso**: ¿el visor debe escribir en `DatosSensiblesAccessLog` en todos los módulos o solo en nóminas y datos sensibles?

---

## 13. Conclusión

La app ya tiene la base técnica (PDF.js instalado, utilidad de miniaturas, tokens de diseño, patrón de URL firmada). Lo que falta es **un visor común**: un componente, un hook y una única puerta de carga de PDF.js. Con eso se eliminan pestañas nuevas, iframes frágiles y visores de terceros en los cinco tipos documentales prioritarios, y se gana una experiencia móvil notablemente mejor, incluida la red lenta.

La consulta **sin conexión** es un proyecto distinto: útil, pero exige decisiones de privacidad y almacenamiento que no deben darse por hechas.
