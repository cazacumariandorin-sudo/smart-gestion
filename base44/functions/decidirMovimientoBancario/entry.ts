import { createClientFromRequest } from 'npm:@base44/sdk@0.8.54';

// Decisión humana sobre un movimiento bancario: confirmar la coincidencia
// propuesta o descartarla. La conciliación queda registrada con su evidencia.

const ROLES_GESTOR = ['admin', 'propietario', 'gerencia', 'administracion', 'contabilidad'];

export default async function (req) {
  try {
    const base44 = createClientFromRequest(req);
    const user = await base44.auth.me().catch((e) => (e.status === 401 ? null : Promise.reject(e)));
    if (!user) return Response.json({ error: 'Unauthorized' }, { status: 401 });

    const body = await req.json().catch(() => ({}));
    const movimientoId = body.movimiento_id;
    const decision = body.decision === 'confirmar' ? 'conciliado' : 'descartado';
    if (!movimientoId) return Response.json({ error: 'Falta el movimiento' }, { status: 400 });

    const movimiento = await base44.asServiceRole.entities.MovimientoBancario.get(movimientoId);
    if (!movimiento) return Response.json({ error: 'El movimiento no existe' }, { status: 404 });

    const esGestor = ROLES_GESTOR.includes(user.role) || user.es_propietario_global;
    if (!esGestor && movimiento.user_email !== user.email) {
      return Response.json({ error: 'Este movimiento no es tuyo' }, { status: 403 });
    }

    await base44.asServiceRole.entities.MovimientoBancario.update(movimientoId, {
      estado: decision,
      decidido_por: user.email,
      decidido_en: new Date().toISOString(),
      nota_decision: String(body.nota || '').trim(),
    });

    // Estado del extracto según lo que quede por decidir.
    const pendientes = await base44.asServiceRole.entities.MovimientoBancario
      .count({ extracto_id: movimiento.extracto_id, estado: 'pendiente' })
      .catch(() => null);
    const conciliados = await base44.asServiceRole.entities.MovimientoBancario
      .count({ extracto_id: movimiento.extracto_id, estado: 'conciliado' })
      .catch(() => 0);

    await base44.asServiceRole.entities.ExtractoBancario.update(movimiento.extracto_id, {
      movimientos_conciliados: conciliados || 0,
      ...(pendientes === 0 ? { estado: 'cerrado' } : {}),
    }).catch(() => {});

    return Response.json({ ok: true, estado: decision, pendientes: pendientes ?? null });
  } catch (error) {
    return Response.json({ error: error.message || 'No se pudo registrar la decisión' }, { status: 500 });
  }
}