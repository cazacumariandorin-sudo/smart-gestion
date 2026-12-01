import { createClientFromRequest } from 'npm:@base44/sdk@0.8.54';

// Cierre de un extracto privado de un trabajador.
// Crea una solicitud de recuperación por cada pago confirmado (solo con la
// evidencia mínima: concepto, importe, fecha y referencia del gasto propio) y
// después borra todos los movimientos y el archivo del extracto, de modo que no
// quede ningún dato bancario privado en la app.

const ROLES_GESTOR = ['admin', 'propietario', 'gerencia', 'administracion', 'contabilidad'];

export default async function (req) {
  try {
    const base44 = createClientFromRequest(req);
    const user = await base44.auth.me().catch((e) => (e.status === 401 ? null : Promise.reject(e)));
    if (!user) return Response.json({ error: 'Unauthorized' }, { status: 401 });

    const body = await req.json().catch(() => ({}));
    const extractoId = body.extracto_id;
    const ids = Array.isArray(body.movimiento_ids) ? body.movimiento_ids : [];
    if (!extractoId) return Response.json({ error: 'Falta el extracto' }, { status: 400 });

    const extracto = await base44.asServiceRole.entities.ExtractoBancario.get(extractoId);
    if (!extracto) return Response.json({ error: 'El extracto no existe' }, { status: 404 });
    if (extracto.ambito !== 'tecnico') {
      return Response.json({ error: 'Este cierre solo se aplica a extractos privados' }, { status: 400 });
    }

    const esGestor = ROLES_GESTOR.includes(user.role) || user.es_propietario_global;
    if (!esGestor && extracto.user_email !== user.email) {
      return Response.json({ error: 'Este extracto privado no es tuyo' }, { status: 403 });
    }

    const { items: movimientos = [] } = await base44.asServiceRole.entities.MovimientoBancario.filter(
      { extracto_id: extractoId },
      { limit: 500 }
    );

    const seleccionados = movimientos.filter((m) => ids.includes(m.id));
    const ahora = new Date().toISOString();

    const solicitudes = seleccionados.map((m) => ({
      concepto: m.concepto || m.propuesta?.etiqueta || 'Pago pendiente de recuperar',
      importe: Number(m.importe) || 0,
      fecha_pago: m.fecha || '',
      gasto_id: m.propuesta?.registro_id || '',
      evidencia: [
        `Pago: ${m.concepto || 'sin concepto'} · ${Number(m.importe || 0).toFixed(2)} € · ${m.fecha || ''}`,
        m.propuesta?.etiqueta ? `Gasto propio: ${m.propuesta.etiqueta}` : '',
        ...(Array.isArray(m.propuesta?.evidencia) ? m.propuesta.evidencia : []),
      ].filter(Boolean).join(' | ').slice(0, 600),
      estado: 'pendiente',
      empresa_id: extracto.empresa_id || '',
      empresa_nombre: extracto.empresa_nombre || '',
      user_email: extracto.user_email || user.email,
      user_nombre: extracto.titular_nombre || user.full_name || '',
      creado_en: ahora,
    }));

    if (solicitudes.length > 0) {
      await base44.asServiceRole.entities.SolicitudRecuperacionPago.bulkCreate(solicitudes);
    }

    // Purga: movimientos fuera y referencia al archivo eliminada.
    await base44.asServiceRole.entities.MovimientoBancario.deleteMany({ extracto_id: extractoId });

    await base44.asServiceRole.entities.ExtractoBancario.update(extractoId, {
      estado: 'purgado',
      archivo_url: '',
      archivo_nombre: 'Extracto eliminado tras el análisis',
      cuenta_enmascarada: '',
      movimientos_propuestos: 0,
      movimientos_conciliados: 0,
      resumen: `${solicitudes.length} solicitud(es) de recuperación creadas. Los movimientos y el archivo privado se han eliminado.`,
      purgado_en: ahora,
    });

    return Response.json({
      ok: true,
      solicitudes: solicitudes.length,
      movimientos_eliminados: movimientos.length,
    });
  } catch (error) {
    return Response.json({ error: error.message || 'No se pudo cerrar el extracto' }, { status: 500 });
  }
}