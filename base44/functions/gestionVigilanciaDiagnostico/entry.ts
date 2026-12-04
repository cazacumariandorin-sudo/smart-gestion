import { createClientFromRequest } from 'npm:@base44/sdk@0.8.25';

const MAX_VIGILANCIAS_ACTIVAS = 5;

function tieneAccesoCompleto(user: any) {
  const role = String(user?.role || '').trim().toLowerCase();
  return role === 'admin' || role === 'propietario' || role === 'gerencia';
}

Deno.serve(async (req: Request) => {
  try {
    const base44 = createClientFromRequest(req);
    const user = await base44.auth.me();
    if (!user) return Response.json({ error: 'Unauthorized' }, { status: 401 });

    const body = await req.json().catch(() => ({}));
    const action = body?.action;

    if (action === 'verificar') {
      const ahora = new Date().toISOString();
      let activa = null;
      try {
        const vig = await base44.asServiceRole.entities.VigilanciaDiagnostico.filter({ user_email: user.email, estado: 'activa' });
        activa = (vig || []).find((v: any) => new Date(v.fecha_fin_prevista) > new Date(ahora)) || null;
        const caducas = (vig || []).filter((v: any) => v.id !== activa?.id && new Date(v.fecha_fin_prevista) <= new Date(ahora));
        for (const v of caducas) {
          await base44.asServiceRole.entities.VigilanciaDiagnostico.update(v.id, { estado: 'expirada', fecha_fin_real: ahora }).catch(() => {});
        }
      } catch (e) {
        console.error('verificar vigilancia:', e);
      }
      return Response.json({ activa: !!activa, vigilancia_id: activa?.id || null, fecha_fin_prevista: activa?.fecha_fin_prevista || null });
    }

    if (!tieneAccesoCompleto(user)) {
      return Response.json({ error: 'Solo Gerencia/Admin/Propietario puede gestionar diagnósticos' }, { status: 403 });
    }

    if (action === 'iniciar') {
      const { user_email, motivo, duracion_horas = 72, comparativa_con_vigilancia_id = null, es_comparativa = false } = body;
      if (!user_email) return Response.json({ error: 'Falta user_email' }, { status: 400 });
      if (user_email.toLowerCase() === String(user.email || '').toLowerCase()) {
        return Response.json({ error: 'No puedes vigilarte a ti mismo; selecciona otro usuario' }, { status: 400 });
      }
      const duracion = Number(duracion_horas);
      if (!Number.isFinite(duracion) || duracion < 1 || duracion > 72) {
        return Response.json({ error: 'La duración debe estar entre 1 y 72 horas' }, { status: 400 });
      }

      const ahora = new Date();
      const todas = await base44.asServiceRole.entities.VigilanciaDiagnostico.filter({ estado: 'activa' });
      const realmenteActivas = (todas || []).filter((v: any) => new Date(v.fecha_fin_prevista) > ahora);
      for (const v of (todas || []).filter((item: any) => new Date(item.fecha_fin_prevista) <= ahora)) {
        await base44.asServiceRole.entities.VigilanciaDiagnostico.update(v.id, { estado: 'expirada', fecha_fin_real: ahora.toISOString() }).catch(() => {});
      }
      if (realmenteActivas.length >= MAX_VIGILANCIAS_ACTIVAS) {
        return Response.json({ error: `Límite alcanzado: máximo ${MAX_VIGILANCIAS_ACTIVAS} vigilancias activas simultáneas` }, { status: 409 });
      }
      const yaVigilado = realmenteActivas.find((v: any) => String(v.user_email).toLowerCase() === String(user_email).toLowerCase());
      if (yaVigilado) return Response.json({ error: 'Ya existe una vigilancia activa para este usuario', vigilancia_id: yaVigilado.id }, { status: 409 });

      let user_role_snapshot = '';
      let user_full_name = '';
      let user_id = '';
      try {
        const usuarios = await base44.asServiceRole.entities.User.filter({ email: user_email });
        if (usuarios?.length) {
          user_role_snapshot = usuarios[0].role || '';
          user_full_name = usuarios[0].full_name || '';
          user_id = usuarios[0].id || '';
        }
      } catch {}
      if (!user_role_snapshot) {
        try {
          const operarios = await base44.asServiceRole.entities.Operario.filter({ user_email });
          if (operarios?.length) {
            user_role_snapshot = operarios[0].role || '';
            user_full_name = operarios[0].name || '';
          }
        } catch {}
      }

      const fechaInicio = ahora.toISOString();
      const fechaFin = new Date(ahora.getTime() + duracion * 3600 * 1000).toISOString();
      const nueva = await base44.asServiceRole.entities.VigilanciaDiagnostico.create({
        user_email, user_id, user_full_name, user_role_snapshot,
        iniciado_por: user.email, fecha_inicio: fechaInicio, fecha_fin_prevista: fechaFin,
        duracion_horas: duracion, estado: 'activa', motivo: motivo || '',
        comparativa_con_vigilancia_id, es_comparativa: !!es_comparativa, eventos_count: 0,
      });
      return Response.json({ success: true, vigilancia: nueva });
    }

    if (action === 'finalizar') {
      const { vigilancia_id, cancelar = false } = body;
      if (!vigilancia_id) return Response.json({ error: 'Falta vigilancia_id' }, { status: 400 });
      const actualizada = await base44.asServiceRole.entities.VigilanciaDiagnostico.update(vigilancia_id, {
        estado: cancelar ? 'cancelada' : 'finalizada', fecha_fin_real: new Date().toISOString(), finalizada_por: user.email,
      });
      return Response.json({ success: true, vigilancia: actualizada });
    }

    if (action === 'listar') {
      const todas = await base44.asServiceRole.entities.VigilanciaDiagnostico.list('-fecha_inicio', 100);
      const ahora = new Date();
      for (const v of todas || []) {
        if (v.estado === 'activa' && new Date(v.fecha_fin_prevista) <= ahora) {
          await base44.asServiceRole.entities.VigilanciaDiagnostico.update(v.id, { estado: 'expirada', fecha_fin_real: ahora.toISOString() }).catch(() => {});
        }
      }
      return Response.json({ activas: (todas || []).filter((v: any) => v.estado === 'activa' && new Date(v.fecha_fin_prevista) > ahora), recientes: (todas || []).filter((v: any) => v.estado !== 'activa').slice(0, 20), limite: MAX_VIGILANCIAS_ACTIVAS });
    }

    if (action === 'listar_usuarios') {
      const usuarios = await base44.asServiceRole.entities.User.list('-created_date', 200);
      return Response.json({ usuarios: (usuarios || []).map((u: any) => ({ id: u.id, email: u.email, full_name: u.full_name, role: u.role })) });
    }

    if (action === 'eventos') {
      const { vigilancia_id, limit = 200 } = body;
      if (!vigilancia_id) return Response.json({ error: 'Falta vigilancia_id' }, { status: 400 });
      return Response.json({ eventos: await base44.asServiceRole.entities.VigilanciaEvento.filter({ vigilancia_id }, '-timestamp', Math.min(Number(limit) || 200, 500)) });
    }

    if (action === 'comparar') {
      let ids = Array.isArray(body.vigilancia_ids) && body.vigilancia_ids.length > 0
        ? body.vigilancia_ids.filter(Boolean).slice(0, 3)
        : [body.vigilancia_a_id, body.vigilancia_b_id].filter(Boolean).slice(0, 3);
      ids = [...new Set(ids)];
      if (ids.length < 2) return Response.json({ error: 'Se necesitan al menos 2 vigilancias para comparar' }, { status: 400 });
      const vigilanciasRaw = await base44.asServiceRole.entities.VigilanciaDiagnostico.filter({ id: { $in: ids } }).catch(async () => {
        const results = [];
        for (const id of ids) { try { results.push(await base44.asServiceRole.entities.VigilanciaDiagnostico.get(id)); } catch {} }
        return results;
      });
      const byId = Object.fromEntries((vigilanciasRaw || []).map((v: any) => [v.id, v]));
      const vigilancias = ids.map(id => byId[id]).filter(Boolean);
      const usuarios = await Promise.all(vigilancias.map(async (v: any, i: number) => {
        const eventos = await base44.asServiceRole.entities.VigilanciaEvento.filter({ vigilancia_id: v.id }, '-timestamp', 500).catch(() => []);
        return { etiqueta: ['A', 'B', 'C'][i], vig: v, eventos, resumen: {
          total: eventos.length, errores: eventos.filter((e: any) => e.tipo_evento === 'error').length,
          promise_rejections: eventos.filter((e: any) => e.tipo_evento === 'promise_rejection').length,
          rutas_unicas: new Set(eventos.filter((e: any) => e.tipo_evento === 'nav').map((e: any) => e.ruta)).size,
          cambios_red: eventos.filter((e: any) => e.tipo_evento === 'red').length,
          primera: eventos.length ? eventos[eventos.length - 1]?.timestamp : null,
          ultima: eventos.length ? eventos[0]?.timestamp : null,
        } };
      }));
      const roles = usuarios.map((r: any) => r.vig.user_role_snapshot || '');
      const out: any = { roles_distintos: new Set(roles.filter(Boolean)).size > 1, roles, usuarios };
      if (usuarios[0]) Object.assign(out, { vig_a: usuarios[0].vig, eventos_a: usuarios[0].eventos, resumen_a: usuarios[0].resumen });
      if (usuarios[1]) Object.assign(out, { vig_b: usuarios[1].vig, eventos_b: usuarios[1].eventos, resumen_b: usuarios[1].resumen });
      if (usuarios[2]) Object.assign(out, { vig_c: usuarios[2].vig, eventos_c: usuarios[2].eventos, resumen_c: usuarios[2].resumen });
      return Response.json(out);
    }

    if (action === 'resumen') {
      const { vigilancia_id } = body;
      if (!vigilancia_id) return Response.json({ error: 'Falta vigilancia_id' }, { status: 400 });
      const [vigilancia, eventos] = await Promise.all([
        base44.asServiceRole.entities.VigilanciaDiagnostico.get(vigilancia_id),
        base44.asServiceRole.entities.VigilanciaEvento.filter({ vigilancia_id }, '-timestamp', 1000),
      ]);
      const porTipo: Record<string, number> = {};
      const rutas: Record<string, number> = {};
      for (const evento of eventos || []) {
        porTipo[evento.tipo_evento] = (porTipo[evento.tipo_evento] || 0) + 1;
        if (evento.tipo_evento === 'nav' && evento.ruta) rutas[evento.ruta] = (rutas[evento.ruta] || 0) + 1;
      }
      return Response.json({ vigilancia, total_eventos: eventos.length, por_tipo: porTipo,
        rutas_top: Object.entries(rutas).sort((a, b) => b[1] - a[1]).slice(0, 10).map(([ruta, count]) => ({ ruta, count })),
        primera: eventos.length ? eventos[eventos.length - 1]?.timestamp : null,
        ultima: eventos.length ? eventos[0]?.timestamp : null });
    }

    if (action === 'informe_periodo') {
      const { fecha_desde, fecha_hasta, max_vigilancias = 50, max_eventos_por_vigilancia = 500 } = body;
      if (!fecha_desde || !fecha_hasta) return Response.json({ error: 'Faltan fecha_desde y fecha_hasta' }, { status: 400 });
      const desde = new Date(fecha_desde);
      const hasta = new Date(fecha_hasta);
      if (Number.isNaN(desde.getTime()) || Number.isNaN(hasta.getTime()) || desde > hasta) {
        return Response.json({ error: 'Rango de fechas inválido' }, { status: 400 });
      }
      const todas = await base44.asServiceRole.entities.VigilanciaDiagnostico.list('-fecha_inicio', 500);
      const enRango = (todas || []).filter((v: any) => {
        const inicio = new Date(v.fecha_inicio);
        const fin = new Date(v.fecha_fin_real || v.fecha_fin_prevista);
        return inicio <= hasta && fin >= desde;
      }).slice(0, Math.min(Number(max_vigilancias) || 50, 100));
      const vigilancias = [];
      for (const v of enRango) {
        const eventos = await base44.asServiceRole.entities.VigilanciaEvento.filter({ vigilancia_id: v.id }, '-timestamp', Math.min(Number(max_eventos_por_vigilancia) || 500, 1000)).catch(() => []);
        const rutas: Record<string, number> = {};
        for (const evento of eventos) if (evento.tipo_evento === 'nav' && evento.ruta) rutas[evento.ruta] = (rutas[evento.ruta] || 0) + 1;
        vigilancias.push({ vigilancia: v, total_eventos: eventos.length,
          rutas_top: Object.entries(rutas).sort((a, b) => b[1] - a[1]).slice(0, 10).map(([ruta, count]) => ({ ruta, count })), eventos });
      }
      return Response.json({ fecha_desde, fecha_hasta, total_vigilancias: vigilancias.length, vigilancias });
    }

    return Response.json({ error: `Acción desconocida: ${action || '(vacía)'}` }, { status: 400 });
  } catch (error) {
    console.error('gestionVigilanciaDiagnostico error:', error);
    const message = error instanceof Error ? error.message : 'Error interno del diagnóstico';
    return Response.json({ error: message }, { status: 500 });
  }
});
