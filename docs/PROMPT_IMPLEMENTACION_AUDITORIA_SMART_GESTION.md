# Prompt de implementación y mejoras — Auditoría SMART-GESTION

> Archivo orientativo para pegar en GitHub Copilot, Copilot Coding Agent o Codespaces.
> Objetivo: convertir el diagnóstico de la auditoría adjunta y su contraste con el código en mejoras verificables, sin alterar comportamiento económico o de permisos sin revisión humana.

## Contexto

Estás trabajando en `cazacumariandorin-sudo/smart-gestion`, una aplicación React 18 + Vite + Base44 SDK.

La auditoría adjunta y el análisis comparativo coinciden en varios puntos:

- la aplicación tiene amplia cobertura funcional;
- hay separación por rutas, componentes, hooks, entidades y funciones backend;
- existen RLS por entidad y permisos por módulo;
- existe una cola offline con reintentos, validación, dead letters y control de cuota;
- existen diagnósticos propios de errores, rechazos y pantalla blanca;
- faltan pruebas automatizadas suficientes;
- no existe un pipeline CI/CD visible;
- no existe una plataforma externa de observabilidad demostrada por el código;
- falta automatizar y verificar Web Vitals y rendimiento;
- algunos documentos describen propuestas que todavía no están implementadas;
- las normas comerciales y fiscales deben conservarse salvo cambio explícito;
- RLS por registro no sustituye RLS por campo; cualquier operación sensible debe pasar por función backend si necesita garantizar separación real.

## Reglas obligatorias

1. No asumir que un archivo documentado ya está desplegado en Base44.
2. Comparar repositorio y entidades reales antes de escribir código.
3. No modificar datos de producción ni ejecutar migraciones reales en una sesión local.
4. Trabajar en una rama nueva con cambios pequeños y revisables.
5. Mantener compatibilidad con los roles existentes:
   - `admin`
   - `propietario`
   - `gerencia`
   - `administracion`
   - `director_comercial`
   - `ingeniero`
   - `jefe_obra`
   - `técnico`
   - `operario`
   - `control_horario`
   - `cliente_obra`
   - `contabilidad`
   - `usuario_demo`
6. Mantener tres capas independientes:
   - navegación y módulos;
   - permisos de acción;
   - RLS y datos.
7. Ocultar una opción en la interfaz no debe considerarse protección de datos.
8. Toda operación económica sensible debe validar rol en el servidor cuando la entidad RLS no garantiza aislamiento por campo.
9. No convertir propuestas documentales en hechos ejecutados sin implementar y probar el flujo.
10. Conservar el modelo Base44: entidades JSONC, SDK de cliente, funciones Deno/TypeScript y componentes React.
11. No introducir TypeScript masivo en una sola fase; priorizar migraciones incrementales.
12. No introducir dependencias nuevas sin necesidad demostrada.
13. No modificar reglas fiscales, IVA, fechas naturales, ciclos de gasto o conciliación sin pruebas específicas.
14. Toda función backend nueva debe comprobar autenticación y rol o autorización de registro.
15. Toda modificación debe incluir pruebas o, como mínimo, un plan de prueba reproducible si la infraestructura todavía no existe.
16. Prohibido borrar datos históricos. Preferir estados, anulaciones y movimientos compensatorios.
17. No ejecutar `git push --force`.
18. Mantener archivos existentes y evitar refactors globales fuera del alcance.

## Objetivo general

Crear una primera línea base de calidad sin reescribir la aplicación:

1. incorporar pruebas automatizadas críticas;
2. incorporar CI que ejecute build, lint y typecheck;
3. mejorar observabilidad con contexto y persistencia;
4. probar cola offline y recuperación ante errores;
5. corregir permisos y errores visibles encontrados;
6. añadir métricas de rendimiento mínimas;
7. documentar el estado real de implementaciones frente a propuestas;
8. preparar una segunda fase de desarrollo sin introducir riesgos económicos.

## Fases

### Fase 1 — Seguridad y permisos

Objetivo: verificar que navegación, acciones y datos están alineados.

Tareas:

- auditar `src/lib/permissions.js` contra `ROLE_MODULE_PERMISSIONS` y `src/lib/hubs.js`;
- comprobar rutas en `src/App.jsx` contra `ProtectedRoute`;
- identificar módulos con permiso de navegación pero sin RLS coherente;
- revisar entidades económicas:
  - `MaterialCatalog`;
  - `MaterialPrecioHistorico`;
  - `MaterialDocumentoOrigen`;
  - `LineaFactura`;
  - `RegistroGasto`;
  - `NotaMensualGasto`;
  - `Presupuesto`;
  - `Order`;
- comprobar operaciones críticas en funciones backend;
- detectar diferencias entre RLS declarada y permisos mostrados por la UI;
- añadir un resumen `SEGURIDAD_AUDITADA.md` con tabla de acción, rol permitido y entidad protegida;
- corregir solo discrepancias demostrables.

Criterios de aceptación:

- ningún módulo protegido se abre por URL sin `ProtectedRoute` o restricción equivalente;
- ningún rol fuera de lista puede ejecutar acciones económicas sensibles;
- las acciones que exigen confianza pasan por backend;
- los cambios por campo sensibles quedan identificados aunque no exista RLS por campo;
- no se amplía acceso por conveniencia de UI.

### Fase 2 — Testing

Crear la infraestructura mínima:

- Vitest;
- entorno de pruebas adecuado para React;
- scripts:
  - `test`;
  - `test:run`;
  - `test:coverage`;
- configuración sin interferir con el build actual.

Prioridad de pruebas:

#### Permisos

- `canAccessModule` por rol;
- plan comercial como recorte, nunca ampliación;
- administradores no recortados por plan;
- rol simulado solo para administradores reales;
- compatibilidad entre nombres con acento y legacy.

#### Offline

- payload CREATE vacío no se procesa;
- UPDATE/DELETE sin id van a dead letter;
- backoff incrementa y está acotado;
- dead letters pueden purgarse;
- cuota excedida muestra el evento;
- sincronización exitosa elimina la cola;
- error de red conserva reintentos;
- reintentos agotados generan dead letter.

#### Cálculos críticos

- horas netas y pausas;
- ciclos naturales de fechas;
- IVA recibido y deducible;
- validación de NIF/NIE/CIF;
- importación de libros IVA;
- cálculo de totales en pedidos;
- normalización de unidades si la oferta se implementa;
- duplicados en importaciones.

#### Componentes

- no montar hooks dinámicamente;
- ProtectedRoute no produce pantalla blanca;
- errores de permisos muestran mensaje seguro;
- animaciones no generan falsos positivos de React no montado.

Criterio mínimo:

- las reglas críticas de permisos, offline y cálculos fiscales deben tener pruebas automatizadas antes de ampliar funcionalidad.

### Fase 3 — CI/CD

Crear `.github/workflows/ci.yml` con:

- checkout;
- setup Node y cache npm;
- `npm ci`;
- `npm run lint`;
- `npm run typecheck`;
- `npm run test:run`;
- `npm run build`;
- concurrencia para cancelar ejecuciones obsoletas;
- permisos mínimos;
- ejecución en pull request y push a rama principal.

No publicar automáticamente a producción.

Opcional después:

- staging manual;
- publicación Base44 mediante proceso documentado;
- revisión de artefactos;
- política de ramas protegidas;
- bloqueo de merges si falla CI.

Criterios:

- el workflow reproduce las comprobaciones disponibles localmente;
- no contiene secretos innecesarios;
- no despliega automáticamente sin aprobación;
- un fallo visible impide merge si se configura protección de rama.

### Fase 4 — Observabilidad

Crear una capa mínima reutilizable:

- `src/lib/logger.ts` o `src/lib/logger.js`;
- contexto: entorno, usuario anonimizado, rol, ruta, request ID si existe;
- niveles: debug, info, warning, error;
- no registrar secretos, tokens, archivos completos ni datos personales innecesarios;
- correlación entre errores frontend y reportes existentes;
- integración con `diagnosticoUtils` sin duplicar todos los errores;
- deduplicación básica de eventos similares;
- límites de frecuencia para no saturar Base44.

Mejorar el diagnóstico actual:

- distinguir crash, rechazo, timeout, red y pantalla blanca;
- evitar falsos positivos de pantalla blanca;
- incluir versión de build y commit;
- conservar una cola local limitada si el reporte no puede enviarse;
- evitar datos sensibles en `stack_trace` si contienen payload o tokens.

Conectar una plataforma externa solo si:

- se configura una clave pública adecuada;
- existe consentimiento o base jurídica definida;
- se aplica sampling;
- se filtran datos personales;
- se documenta la política de conservación.

### Fase 5 — Rendimiento

Medir antes de optimizar:

- Vite build size;
- tamaño de chunks;
- tiempo de primer render;
- tiempo de autenticación;
- P95 de consultas críticas;
- errores de almacenamiento offline;
- tamaño de payload.

Implementar primero:

- mantención de React Query existente;
- revisión de query keys duplicadas;
- invalidaciones sin invalidar dominios completos innecesariamente;
- paginación o límites en listas grandes;
- memoización solo donde exista prueba o medición;
- detección de Web Vitals:
  - LCP;
  - CLS;
  - INP;
  - FCP como métrica secundaria.

No reducir funcionalidades por optimizar el bundle.

Criterio:

- publicar una medida inicial antes de mejoras;
- explicar cambios con métricas antes/después;
- no inventar resultados P95 sin ejecución real.

### Fase 6 — Calidad de código

- mantener JavaScript y TypeScript mixtos, migrando únicamente archivos críticos;
- corregir accesos a propiedades sin validar de forma localizada;
- centralizar utilidades duplicadas solo si reduce riesgo real;
- revisar archivos grandes y extraer servicios/hooks pequeños;
- evitar nuevos modelos paralelos de usuario o rol;
- usar `getMiRol` o fuente real equivalente para operaciones backend;
- eliminar diagnósticos temporales solo después de reemplazarlos;
- completar JSDoc o tipos en utilidades críticas.

No iniciar una migración total a TypeScript en esta fase.

### Fase 7 — Integridad económica

No mezclar fuentes sin trazabilidad:

- oferta;
- presupuesto;
- pedido;
- albarán;
- factura;
- histórico real.

Antes de modificar módulos económicos:

- distinguir ofertas de compras;
- no actualizar `MaterialCatalog.precio_neto` desde una proforma no validada;
- no actualizar `MaterialPrecioHistorico` desde una oferta;
- mantener factura validada como fuente de precio pagado;
- conservar IVA, base, descuento y moneda;
- normalizar unidades solo con factor explícito;
- revisar ciclo mensual y base temporal documento/pago;
- conservar enlaces documento-pedido-factura.

Toda mejora económica que modifique importe, IVA o margen debe incluir pruebas unitarias.

### Fase 8 — RGPD y datos sensibles

Documentar como mínimo:

- qué datos personales se recopilan;
- para qué se usan;
- dónde se almacenan;
- quién puede leerlos;
- cuánto tiempo se conservan;
- cómo se exportan;
- cómo se eliminan o anonimizan;
- qué registros se consideran auditables;
- qué proveedores externos reciben datos.

Funciones recomendadas:

- exportación limitada por rol;
- eliminación controlada;
- rectificación;
- auditoría de lectura si la entidad lo permite;
- bloqueo de datos sensibles para roles no autorizados.

No declarar cumplimiento RGPD sin validar políticas, retención y contratos con proveedores.

## Entregables

Crear o actualizar:

- `docs/AUDITORIA_IMPLEMENTACION_SMART_GESTION.md`;
- `.github/workflows/ci.yml`;
- configuración de Vitest;
- suite mínima de tests;
- `src/lib/logger.js` o equivalente;
- documentación de observabilidad;
- checklist de release;
- informe de resultados antes/después.

No crear los entregables ejecutables en una sola entrega si elevan mucho el riesgo. Dividir en PR pequeños:

1. PR de infraestructura de tests.
2. PR de CI.
3. PR de permisos y pruebas críticas.
4. PR de cola offline y observabilidad.
5. PR de rendimiento.
6. PR de integración económica.

## Proceso de entrega

Antes de modificar:

1. crear rama desde `main`;
2. revisar estado git;
3. listar archivos que se cambiarán;
4. ejecutar baseline:

```bash
npm ci
npm run lint
npm run typecheck
npm run build
npm test -- --run
```

Después:

1. implementar una fase;
2. añadir o actualizar pruebas;
3. ejecutar comprobaciones;
4. revisar el diff;
6. no publicar ni crear una etiqueta;
7. informar cambios y riesgos;
8. solicitar revisión humana antes de merge.

## Comandos recomendados en Codespaces

```bash
git switch main
git pull --ff-only origin main
git switch -c mejora/auditoria-pr0
npm ci
npm run lint
npm run typecheck
npm run build
```

## Prohibiciones

No:

- subir PDFs o documentos reales a Base44 desde datos de prueba;
- usar datos personales reales en tests;
- usar credenciales reales en archivos;
- guardar secretos en `.env.local` dentro de Git;
- sustituir RLS por comprobaciones solo de UI;
- crear una migración masiva sin dry-run;
- borrar o sobrescribir registros históricos;
- modificar contabilidad por SQL directo;
- declarar una mejora terminada sin prueba reproducible;
- mezclar la puntuación de auditoría con mediciones reales.

## Respuesta esperada del agente

Al final de cada fase, informar:

- archivos modificados;
- cambios realizados;
- pruebas ejecutadas;
- errores encontrados;
- riesgos pendientes;
- entidades Base44 afectadas;
- instrucciones de despliegue manual;
- próximos pasos;
- si no pudo ejecutar algo por falta de acceso o credenciales.

No cerrar la tarea con “todo listo” si no existieron verificaciones ejecutables.
