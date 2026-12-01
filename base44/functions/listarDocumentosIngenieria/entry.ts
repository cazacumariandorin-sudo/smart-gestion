import { createClientFromRequest } from 'npm:@base44/sdk@0.8.54';

// Tipos de Ingeniería que son documentación técnica de la obra (planos, esquemas,
// fichas, listados). Nunca se devuelven los documentos comerciales (factura,
// albarán, proforma, pedido, presupuesto), que son de uso interno.
const TIPOS_TECNICOS = [
  'plano_planta',
  'esquema_conexion',
  'pid_proceso',
  'ficha_tecnica_equipo',
  'listado_puntos',
  'lista_material',
];

export default async function (req) {
  try {
    const base44 = createClientFromRequest(req);
    const user = await base44.auth.me().catch((e) => (e.status === 401 ? null : Promise.reject(e)));
    if (!user) return Response.json({ error: 'Unauthorized' }, { status: 401 });

    // Lectura acotada por tipo: cualquier rol de la obra puede ver los planos,
    // pero esta función nunca expone los documentos comerciales.
    const { items: docs = [] } = await base44.asServiceRole.entities.MaterialDocumentoOrigen.filter(
      { tipo: { $in: TIPOS_TECNICOS } },
      { sort: '-created_date', limit: 300 }
    );

    return Response.json({
      documentos: docs.map((d) => ({
        id: d.id,
        tipo: d.tipo,
        nombre_archivo: d.nombre_archivo || '',
        numero_documento: d.numero_documento || '',
        revision: d.revision || '',
        fecha_documento: d.fecha_documento || '',
        proveedor_nombre: d.proveedor_nombre || '',
        archivo_url_mejorado: d.archivo_url_mejorado || d.archivo_url_original || '',
        obra_id: d.obra_id || '',
        obra_name: d.obra_name || '',
        estado: d.estado || '',
      })),
    });
  } catch (error) {
    return Response.json({ error: error.message }, { status: 500 });
  }
}