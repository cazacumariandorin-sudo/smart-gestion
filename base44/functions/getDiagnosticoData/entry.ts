import { createClientFromRequest } from 'npm:@base44/sdk@0.8.40';

/**
 * Backend for the diagnostics module. The global owner (propietario) and
 * company management (admin/gerencia) have full access; external IT users
 * require an active DiagnosticoAcceso grant.
 */
export default async function (req: Request): Promise<Response> {
  try {
    const base44 = createClientFromRequest(req);
    const user = await base44.auth.me();
    if (!user) return Response.json({ error: 'Unauthorized' }, { status: 401 });

    const body = await req.json().catch(() => ({}));
    const action = body?.action || 'list_sesiones';
    const role = String(user.role || '').trim().toLowerCase();
    const hasFullAccess = ['admin', 'propietario', 'gerencia'].includes(role);
    let acceso = null;

    if (!hasFullAccess) {
      const accesos = await base44.asServiceRole.entities.DiagnosticoAcceso.filter({
        user_email: user.email,
        activo: true,
      });
      acceso = (accesos || []).find((item: any) =>
        !item.fecha_expiracion || new Date(item.fecha_expiracion) >= new Date()
      ) || null;
      if (!acceso) {
        return Response.json({ error: 'Forbidden — no autorizado al módulo de Diagnóstico' }, { status: 403 });
      }
    }

    const sr = base44.asServiceRole;
    if (action === 'list_sesiones') {
      const parsedLimit = Number.parseInt(String(body.limit || '100'), 10);
      const limit = Number.isFinite(parsedLimit) ? Math.min(Math.max(parsedLimit, 1), 500) : 100;
      const filtro: Record<string, unknown> = {};
      if (body.user_email) filtro.user_email = body.user_email;
      if (body.tipo) filtro.tipo = body.tipo;
      if (body.estado) filtro.estado = body.estado;
      if (body.severidad) filtro.severidad = body.severidad;
      const sesiones = await sr.entities.DiagnosticoSesion.filter(filtro, body.sort || '-created_date', limit);
      return Response.json({ sesiones });
    }

    if (action === 'get_sesion') {
      if (!body.sesion_id) return Response.json({ error: 'sesion_id requerido' }, { status: 400 });
      return Response.json({ sesion: await sr.entities.DiagnosticoSesion.get(body.sesion_id) });
    }

    if (action === 'update_sesion') {
      if (!body.sesion_id) return Response.json({ error: 'sesion_id requerido' }, { status: 400 });
      if (body.estado === 'resuelto') {
        await sr.entities.DiagnosticoSesion.delete(body.sesion_id);
        return Response.json({ ok: true, eliminada: true });
      }
      const update: Record<string, unknown> = { revisado_por: user.email, fecha_revision: new Date().toISOString() };
      if (body.estado) update.estado = body.estado;
      if (body.comentario_soporte !== undefined) update.comentario_soporte = body.comentario_soporte;
      if (body.severidad) update.severidad = body.severidad;
      return Response.json({ sesion: await sr.entities.DiagnosticoSesion.update(body.sesion_id, update) });
    }

    if (action === 'delete_sesion') {
      if (!body.sesion_id) return Response.json({ error: 'sesion_id requerido' }, { status: 400 });
      await sr.entities.DiagnosticoSesion.delete(body.sesion_id);
      return Response.json({ ok: true });
    }

    if (action === 'list_accesos') {
      return Response.json({ accesos: await sr.entities.DiagnosticoAcceso.filter({}, '-created_date', 200) });
    }

    if (action === 'create_acceso') {
      if (!hasFullAccess) return Response.json({ error: 'Forbidden — solo Gerencia/Admin/Propietario' }, { status: 403 });
      if (!body.user_email || !body.rol_asignado) {
        return Response.json({ error: 'user_email y rol_asignado requeridos' }, { status: 400 });
      }
      const existentes = await sr.entities.DiagnosticoAcceso.filter({ user_email: body.user_email });
      const datos = {
        activo: true,
        rol_asignado: body.rol_asignado,
        user_name: body.user_name || existentes[0]?.user_name || '',
        autorizado_por: user.email,
        fecha_autorizacion: new Date().toISOString(),
        fecha_expiracion: body.fecha_expiracion || null,
        notas: body.notas || '',
      };
      if (existentes?.length) {
        return Response.json({ acceso: await sr.entities.DiagnosticoAcceso.update(existentes[0].id, datos) });
      }
      return Response.json({ acceso: await sr.entities.DiagnosticoAcceso.create({
        user_email: body.user_email,
        user_id: body.user_id || null,
        ...datos,
      }) });
    }

    if (action === 'update_acceso') {
      if (!hasFullAccess) return Response.json({ error: 'Forbidden — solo Gerencia/Admin/Propietario' }, { status: 403 });
      if (!body.acceso_id) return Response.json({ error: 'acceso_id requerido' }, { status: 400 });
      const update: Record<string, unknown> = {};
      for (const key of ['rol_asignado', 'activo', 'user_name', 'fecha_expiracion', 'notas']) {
        if (body[key] !== undefined) update[key] = body[key];
      }
      return Response.json({ acceso: await sr.entities.DiagnosticoAcceso.update(body.acceso_id, update) });
    }

    if (action === 'delete_acceso') {
      if (!hasFullAccess) return Response.json({ error: 'Forbidden — solo Gerencia/Admin/Propietario' }, { status: 403 });
      if (!body.acceso_id) return Response.json({ error: 'acceso_id requerido' }, { status: 400 });
      await sr.entities.DiagnosticoAcceso.delete(body.acceso_id);
      return Response.json({ ok: true });
    }

    if (action === 'check_access') {
      return Response.json({
        autorizado: true,
        isGerencia: hasFullAccess,
        rol_asignado: acceso?.rol_asignado || (hasFullAccess ? role : null),
        user_email: user.email,
        user_name: user.full_name || '',
      });
    }

    return Response.json({ error: `Acción no reconocida: ${action}` }, { status: 400 });
  } catch (error) {
    console.error('Error getDiagnosticoData:', error);
    const message = error instanceof Error ? error.message : 'Error interno del servicio de diagnóstico';
    return Response.json({ error: message }, { status: 500 });
  }
}
