import { createClientFromRequest } from 'npm:@base44/sdk@0.8.54';

// Clasificación automática de la documentación con análisis IA.
// Revisa los documentos guardados (MaterialDocumentoOrigen), deduce el tipo real
// leyendo el contenido del archivo y completa número, revisión, fecha, proveedor
// y el nombre original del archivo.

const ROLES_PERMITIDOS = ['admin', 'propietario', 'gerencia', 'administracion', 'director_comercial', 'jefe_obra', 'ingeniero'];

const TIPOS = [
  'factura', 'albaran', 'ticket', 'proforma', 'pedido', 'presupuesto',
  'listado_puntos', 'lista_material', 'esquema_conexion', 'pid_proceso',
  'esquema_hidraulico', 'plano_planta', 'ficha_tecnica_equipo', 'otro',
];

const ESQUEMA = {
  type: 'object',
  properties: {
    tipo: { type: 'string', enum: TIPOS },
    numero_documento: { type: 'string' },
    revision: { type: 'string' },
    fecha_documento: { type: 'string' },
    proveedor_nombre: { type: 'string' },
    titulo: { type: 'string' },
    confianza: { type: 'number' },
  },
  required: ['tipo', 'confianza'],
};

// Módulo de la app en el que se muestra cada tipo de documento. La reubicación
// no copia ni mueve el archivo: asigna el módulo correcto y deja traza.
const MODULO_POR_TIPO = {
  plano_planta: 'planos',
  esquema_conexion: 'planos',
  pid_proceso: 'planos',
  esquema_hidraulico: 'planos',
  ficha_tecnica_equipo: 'manuales',
  factura: 'gastos',
  albaran: 'gastos',
  ticket: 'gastos',
  proforma: 'gastos',
  pedido: 'gastos',
  presupuesto: 'documentos',
  listado_puntos: 'ingenieria',
  lista_material: 'ingenieria',
};

const LOTE = 5;

// Los archivos subidos llevan delante un hash; el nombre original va detrás.
function nombreOriginalDesdeUrl(url) {
  try {
    const limpio = String(url || '').split('?')[0];
    const base = decodeURIComponent(limpio.split('/').pop() || '');
    return base.replace(/^[0-9a-f]{16,}_/i, '') || '';
  } catch {
    return '';
  }
}

function esPendiente(doc) {
  return doc.tipo === 'otro' || !doc.tipo || !doc.nombre_archivo || doc.estado === 'pendiente_revision';
}

function urlDocumento(doc) {
  return doc.archivo_url_mejorado || doc.archivo_url_original || '';
}

/**
 * Módulo que corresponde a un documento según su tipo ya clasificado y, si el
 * tipo es "otro", según su nombre, carpeta de origen o extensión.
 * Devuelve null cuando no hay datos suficientes para ubicarlo.
 */
function moduloDelDocumento(doc) {
  const porTipo = MODULO_POR_TIPO[doc.tipo];
  const url = urlDocumento(doc);
  const pista = `${doc.nombre_archivo || nombreOriginalDesdeUrl(url)} ${doc.carpeta_origen || ''}`
    .toLowerCase();

  // Un tipo técnico ya clasificado manda sobre el nombre.
  if (porTipo && porTipo !== 'gastos') return porTipo;

  // Nóminas, manuales y planos se reconocen por el nombre aunque el tipo sea comercial.
  if (/n[oó]mina|nomina|payroll|recibo de salario/.test(pista)) return 'nominas';
  if (/manual|instrucci[oó]n|datasheet|ficha t[eé]cnica/.test(pista)) return 'manuales';
  if (/plano|planta|esquema|unifilar|p&id|disposici[oó]n|\bdisp\b|secci[oó]n|alzado/.test(pista)) return 'planos';

  if (porTipo === 'gastos') return 'gastos';
  if (/\.(jpe?g|png|webp|heic|gif)$/i.test(url)) return 'fotos';
  return null;
}

export default async function (req) {
  try {
    const base44 = createClientFromRequest(req);
    const user = await base44.auth.me().catch((e) => (e.status === 401 ? null : Promise.reject(e)));
    if (!user) return Response.json({ error: 'Unauthorized' }, { status: 401 });
    if (!ROLES_PERMITIDOS.includes(user.role)) {
      return Response.json({ error: 'Tu rol no puede clasificar la documentación' }, { status: 403 });
    }

    const body = await req.json().catch(() => ({}));
    const accion = body.accion === 'contar'
      ? 'contar'
      : body.accion === 'ubicar' ? 'ubicar' : 'clasificar';
    const ids = Array.isArray(body.ids) ? body.ids : [];
    const limite = Math.min(Math.max(Number(body.limite) || LOTE, 1), 12);

    const { items: todos = [] } = await base44.asServiceRole.entities.MaterialDocumentoOrigen.filter(
      {},
      { sort: '-created_date', limit: 400 }
    );

    const pendientes = ids.length
      ? todos.filter((d) => ids.includes(d.id))
      : todos.filter(esPendiente);

    if (accion === 'contar') {
      return Response.json({
        total: todos.length,
        pendientes: pendientes.length,
        sin_archivo: pendientes.filter((d) => !urlDocumento(d)).length,
        sin_ubicar: todos.filter((d) => !d.modulo_documental).length,
        reubicados: todos.filter((d) => !!d.reubicado_en).length,
      });
    }

    // Reubicación: asigna el módulo que corresponde a cada documento ya
    // clasificado. Es determinista (sin IA) y no copia archivos.
    if (accion === 'ubicar') {
      const movidos = [];
      const sinUbicar = [];
      const cambios = [];
      const trazas = [];
      const ahora = new Date().toISOString();

      for (const doc of todos) {
        const destino = moduloDelDocumento(doc);
        if (!destino) {
          if (!doc.modulo_documental) sinUbicar.push({ id: doc.id, nombre: doc.nombre_archivo || nombreOriginalDesdeUrl(urlDocumento(doc)) });
          continue;
        }
        const origen = doc.modulo_documental || 'documentos';
        if (origen === destino) continue;

        cambios.push({
          id: doc.id,
          modulo_documental: destino,
          modulo_detectado: origen,
          reubicado_en: ahora,
          reubicacion_nota: doc.tipo === 'otro'
            ? 'Ubicado por el nombre y la carpeta del archivo'
            : `Ubicado por el tipo de documento (${doc.tipo})`,
        });

        trazas.push({
          documento_id: doc.id,
          nombre_archivo: doc.nombre_archivo || nombreOriginalDesdeUrl(urlDocumento(doc)),
          tipo_detectado: doc.tipo || 'otro',
          modulo_origen: origen,
          modulo_destino: destino,
          movido: true,
          motivo: doc.tipo === 'otro' ? 'Deducido del nombre y la carpeta del archivo' : `Tipo ${doc.tipo}`,
          obra_id: doc.obra_id || '',
          obra_name: doc.obra_name || '',
          empresa_id: doc.empresa_id || '',
          ejecutado_por: user.email,
          ejecutado_en: ahora,
        });

        movidos.push({ id: doc.id, nombre: doc.nombre_archivo || '', de: origen, a: destino });
      }

      // Por lotes para no agotar el tiempo de la función.
      for (let i = 0; i < cambios.length; i += 200) {
        await base44.asServiceRole.entities.MaterialDocumentoOrigen.bulkUpdate(cambios.slice(i, i + 200));
      }
      for (let i = 0; i < trazas.length; i += 200) {
        await base44.asServiceRole.entities.ReubicacionDocumento.bulkCreate(trazas.slice(i, i + 200));
      }

      return Response.json({
        total: todos.length,
        revisados: todos.length,
        movidos: movidos.length,
        sin_ubicar: sinUbicar.length,
        detalle: movidos.slice(0, 20),
        ejemplos_sin_ubicar: sinUbicar.slice(0, 10),
      });
    }

    const lote = pendientes.slice(0, limite);
    if (lote.length === 0) {
      return Response.json({ total: todos.length, pendientes: 0, procesados: 0, actualizados: 0, errores: [], restantes: 0 });
    }

    const resultados = await Promise.allSettled(lote.map(async (doc) => {
      const url = doc.archivo_url_mejorado || doc.archivo_url_original;
      if (!url) throw new Error('El documento no tiene archivo');

      const nombreOriginal = doc.nombre_archivo || nombreOriginalDesdeUrl(url);
      const prompt = [
        'Eres un archivero técnico de una empresa de instalaciones industriales (BMS, refrigeración, climatización, electricidad).',
        'Analiza el documento adjunto y clasifícalo.',
        '',
        'CATÁLOGO DE TIPOS (elige exactamente uno):',
        '- factura: factura de proveedor, con IVA, número y NIF.',
        '- albaran: albarán o nota de entrega de material, sin IVA.',
        '- ticket: ticket o recibo simplificado de compra.',
        '- proforma: factura proforma u oferta con precios pendiente de pedido.',
        '- pedido: pedido u orden de compra emitida a un proveedor.',
        '- presupuesto: presupuesto de obra o instalación con partidas y precios.',
        '- listado_puntos: listado de puntos de control o señales de BMS (tabla de puntos, direcciones, descripciones).',
        '- lista_material: relación de materiales sin precios.',
        '- esquema_conexion: esquema eléctrico, unifilar o de conexión.',
        '- pid_proceso: diagrama P&ID de proceso, con instrumentos y líneas.',
        '- esquema_hidraulico: esquema hidráulico de tuberías, válvulas y equipos.',
        '- plano_planta: plano de planta, alzado o sección con distribución.',
        '- ficha_tecnica_equipo: ficha técnica, datasheet o manual de un equipo.',
        '- otro: no encaja en ninguno de los anteriores.',
        '',
        'REGLAS:',
        '1. Lee solo lo que figura en el documento. Si un dato no aparece, devuélvelo como cadena vacía. No lo inventes.',
        '2. numero_documento: el número impreso del documento. Si no hay, "".',
        '3. revision: el código de revisión impreso (R00, R3B, Rev. A...). Si no hay, "".',
        '4. fecha_documento: en formato AAAA-MM-DD, solo si figura.',
        '5. proveedor_nombre: la empresa emisora o el fabricante que aparece.',
        '6. titulo: título corto y descriptivo del contenido.',
        '7. confianza: entre 0 y 1 según la seguridad de la clasificación. Si dudas entre dos tipos, baja la confianza.',
        '',
        `Nombre del archivo original: ${nombreOriginal || '(sin nombre)'}. Úsalo solo como pista: manda lo que dice el documento.`,
      ].join('\n');

      const datos = await base44.asServiceRole.integrations.Core.InvokeLLM({
        prompt,
        file_urls: [url],
        response_json_schema: ESQUEMA,
      });

      const confianza = Number(datos?.confianza) || 0;
      const tipo = TIPOS.includes(datos?.tipo) ? datos.tipo : 'otro';
      const cambios = {};

      if (tipo !== 'otro' && confianza >= 0.4) cambios.tipo = tipo;
      if (datos?.numero_documento) cambios.numero_documento = String(datos.numero_documento).trim();
      if (datos?.revision) cambios.revision = String(datos.revision).trim();
      if (/^\d{4}-\d{2}-\d{2}$/.test(datos?.fecha_documento || '')) cambios.fecha_documento = datos.fecha_documento;
      if (datos?.proveedor_nombre) cambios.proveedor_nombre = String(datos.proveedor_nombre).trim();

      // Nombre original del archivo: se conserva tal cual, sin renombrar el fichero.
      if (!doc.nombre_archivo && nombreOriginal) cambios.nombre_archivo = nombreOriginal;
      if (!cambios.tipo) cambios.estado = doc.estado === 'procesado' ? 'procesado' : 'pendiente_revision';
      else cambios.estado = 'procesado';

      // Ubicación: el documento va al módulo que le corresponde por su tipo real.
      const tipoFinal = cambios.tipo || doc.tipo;
      const destino = moduloDelDocumento({ ...doc, tipo: tipoFinal, nombre_archivo: cambios.nombre_archivo || doc.nombre_archivo });
      const origenModulo = doc.modulo_documental || 'documentos';
      const reubicado = !!destino && destino !== origenModulo;
      if (destino) {
        cambios.modulo_documental = destino;
        if (reubicado) {
          cambios.modulo_detectado = origenModulo;
          cambios.reubicado_en = new Date().toISOString();
          cambios.reubicacion_nota = `Ubicado por el tipo de documento (${tipoFinal})`;
        }
      } else {
        cambios.reubicacion_nota = 'Sin datos suficientes para asignar módulo';
      }

      await base44.asServiceRole.entities.MaterialDocumentoOrigen.update(doc.id, cambios);

      if (reubicado) {
        await base44.asServiceRole.entities.ReubicacionDocumento.create({
          documento_id: doc.id,
          nombre_archivo: cambios.nombre_archivo || doc.nombre_archivo || '',
          tipo_detectado: tipoFinal,
          modulo_origen: origenModulo,
          modulo_destino: destino,
          movido: true,
          motivo: `Tipo ${tipoFinal}`,
          obra_id: doc.obra_id || '',
          obra_name: doc.obra_name || '',
          empresa_id: doc.empresa_id || '',
          ejecutado_por: user.email,
          ejecutado_en: new Date().toISOString(),
        }).catch(() => {});
      }

      return { id: doc.id, tipo: tipoFinal, modulo: destino || null, reubicado, confianza };
    }));

    const ok = resultados.filter((r) => r.status === 'fulfilled');
    const errores = resultados
      .map((r, i) => (r.status === 'rejected' ? { id: lote[i].id, error: r.reason?.message || 'Error al clasificar' } : null))
      .filter(Boolean);

    return Response.json({
      total: todos.length,
      pendientes: pendientes.length,
      procesados: lote.length,
      actualizados: ok.length,
      reubicados: ok.filter((r) => r.value.reubicado).length,
      errores,
      restantes: Math.max(pendientes.length - lote.length, 0),
      muestras: ok.map((r) => r.value),
    });
  } catch (error) {
    return Response.json({ error: error.message }, { status: 500 });
  }
}