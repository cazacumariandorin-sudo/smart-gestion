import { createClientFromRequest } from 'npm:@base44/sdk@0.8.31';
import { ROLES_FACTURA_BORRADOR } from '../../shared/presupuestoReglas.ts';
import { ROLES_DESVINCULAR, compararConLibro, presupuestoFacturado } from '../../shared/vinculoFactura.ts';

/**
 * vincularFacturaOficial — Fase 4.
 *  - `solo_comprobar`: busca la factura oficial en el libro de IVA y compara; no cambia nada.
 *  - Vincular: la factura borrador PREPARADA pasa a "emitida" y se enlaza con su registro del libro de IVA. Si hay diferencias
 *    (base, total o NIF), hace falta `confirmar_diferencias`. Si procede de un presupuesto y lo facturado cubre su importe,
 *    el presupuesto pasa a "facturado" (con facturación por tramos, solo cuando la suma llega al importe).
 *  - `desvincular`: deshace el vínculo (admin, propietario, gerencia y administración): vuelve a "preparada" y, si hacía falta,
 *    el presupuesto vuelve a "aceptado".
 * La factura oficial nunca la crea la app: solo se reconoce la que ya existe en el libro (DOC-02).
 */
Deno.serve(async (req) => {
  try {
    const base44 = createClientFromRequest(req);
    const user = await base44.auth.me();
    if (!user) return Response.json({ error: 'Unauthorized' }, { status: 401 });
    if (!ROLES_FACTURA_BORRADOR.includes(user.role)) {
      return Response.json({ error: 'Forbidden: no tienes permisos para gestionar facturas borrador' }, { status: 403 });
    }

    const { id, solo_comprobar = false, confirmar_diferencias = false, desvincular = false } = await req.json();
    if (!id) return Response.json({ error: 'Falta el id de la factura borrador', code: 'FALTAN_CAMPOS' }, { status: 400 });
    const db = base44.asServiceRole.entities;
    const f = await base44.entities.FacturaBorrador.get(id).catch(() => null);
    if (!f) return Response.json({ error: 'Factura borrador no encontrada' }, { status: 404 });
    const ahora = new Date().toISOString();

    // ── Deshacer un vínculo ────────────────────────────────────────────────────
    if (desvincular) {
      if (!ROLES_DESVINCULAR.includes(user.role)) return Response.json({ error: 'Forbidden: no puedes deshacer un vínculo con la factura oficial' }, { status: 403 });
      if (f.estado !== 'emitida') return Response.json({ error: 'La factura no está vinculada con una factura oficial', code: 'NO_EMITIDA' }, { status: 409 });
      const historial = [...(f.historial_estados || []), { estado: 'preparada', fecha: ahora, por: user.email, motivo: `Vínculo con la factura oficial ${f.numero_oficial} deshecho` }];
      await base44.entities.FacturaBorrador.update(id, { estado: 'preparada', factura_iva_id: '', emitida_fecha: '', vinculado_por: '', vinculo_diferencias: [], historial_estados: historial });
      let presupuesto: any = null;
      if (f.presupuesto_id) {
        const pres = await db.Presupuesto.get(f.presupuesto_id).catch(() => null);
        if (pres) {
          const todas = await db.FacturaBorrador.list('-created_date', 1000);
          const r = presupuestoFacturado(pres, todas);
          if (pres.estado === 'facturado' && !r.facturado) {
            await db.Presupuesto.update(pres.id, { estado: 'aceptado', historial_estados: [...(pres.historial_estados || []), { estado: 'aceptado', fecha: ahora, por: user.email, motivo: `Deshecho el vínculo con la factura oficial ${f.numero_oficial}` }] });
          }
          presupuesto = { id: pres.id, codigo_registro: pres.codigo_registro, estado: pres.estado === 'facturado' && !r.facturado ? 'aceptado' : pres.estado, facturado: r.importeFacturado, importe: pres.importe };
        }
      }
      return Response.json({ success: true, data: { ...f, estado: 'preparada', factura_iva_id: '', emitida_fecha: '', vinculado_por: '', vinculo_diferencias: [], historial_estados: historial }, presupuesto, mensaje: 'Vínculo deshecho' });
    }

    // ── Comprobar o vincular ───────────────────────────────────────────────────
    if (f.estado === 'emitida') return Response.json({ error: `Esta factura ya está vinculada con la factura oficial ${f.numero_oficial}`, code: 'YA_EMITIDA' }, { status: 409 });
    if (f.estado !== 'preparada' || !String(f.numero_oficial || '').trim()) {
      return Response.json({ error: 'Solo se puede vincular una factura preparada para Contasimple (con su número oficial confirmado)', code: 'NO_PREPARADA' }, { status: 409 });
    }
    const libro = await db.FacturaIVA.filter({ tipo: 'emitida' }, '-fecha_factura', 5000);
    const cliente = await db.Client.get(f.cliente_id).catch(() => null);
    const cmp = compararConLibro({ borrador: f, cliente, libro });

    if (solo_comprobar) return Response.json({ success: true, ...cmp });
    if (!cmp.encontrada) {
      return Response.json({ error: `La factura ${f.numero_oficial} todavía no aparece en el libro de IVA. Importa el último export de Contasimple y vuelve a intentarlo.`, code: 'FACTURA_OFICIAL_NO_ENCONTRADA' }, { status: 409 });
    }
    if (cmp.ambigua) {
      return Response.json({ error: `Hay varias facturas distintas con el número ${f.numero_oficial} en el libro de IVA: revísalo antes de vincular.`, code: 'FACTURA_OFICIAL_AMBIGUA', oficial: cmp.oficial }, { status: 409 });
    }
    if (!cmp.coincide && !confirmar_diferencias) {
      return Response.json({ error: 'La factura oficial no coincide con el borrador. Revisa las diferencias y confírmalas para vincular.', code: 'DIFERENCIAS', diferencias: cmp.diferencias, oficial: cmp.oficial }, { status: 409 });
    }
    const oficial = cmp.oficial!;
    const todas = await db.FacturaBorrador.list('-created_date', 1000);
    const yaVinculada = todas.find((o: any) => o.id !== id && o.estado === 'emitida' && o.factura_iva_id === oficial.ids[0]);
    if (yaVinculada) {
      return Response.json({ error: `Esa factura oficial ya está vinculada con ${yaVinculada.codigo_registro || yaVinculada.id}`, code: 'YA_VINCULADA' }, { status: 409 });
    }

    const motivo = [`Vinculada con la factura oficial ${oficial.numero_factura} del libro de IVA`, !cmp.coincide ? `diferencias confirmadas: ${cmp.diferencias.join('; ')}` : ''].filter(Boolean).join(' · ');
    const historial = [...(f.historial_estados || []), { estado: 'emitida', fecha: ahora, por: user.email, motivo }];
    const cambios = { estado: 'emitida', factura_iva_id: oficial.ids[0], emitida_fecha: ahora, vinculado_por: user.email, vinculo_diferencias: cmp.coincide ? [] : cmp.diferencias };
    await base44.entities.FacturaBorrador.update(id, { ...cambios, historial_estados: historial });

    // El presupuesto de origen pasa a "facturado" cuando lo facturado cubre su importe
    let presupuesto: any = null;
    if (f.presupuesto_id) {
      const pres = await db.Presupuesto.get(f.presupuesto_id).catch(() => null);
      if (pres) {
        const emitidas = await db.FacturaBorrador.list('-created_date', 1000);
        const r = presupuestoFacturado(pres, emitidas);
        let estadoPres = pres.estado;
        if (r.facturado && pres.estado === 'aceptado') {
          estadoPres = 'facturado';
          await db.Presupuesto.update(pres.id, { estado: 'facturado', historial_estados: [...(pres.historial_estados || []), { estado: 'facturado', fecha: ahora, por: user.email, motivo: `Facturado con la factura oficial ${oficial.numero_factura}` }] });
        }
        presupuesto = { id: pres.id, codigo_registro: pres.codigo_registro, estado: estadoPres, facturado: r.importeFacturado, importe: pres.importe };
      }
    }
    return Response.json({ success: true, data: { ...f, ...cambios, historial_estados: historial }, presupuesto, mensaje: `Vinculada con la factura oficial ${oficial.numero_factura}` });
  } catch (error) {
    return Response.json({ error: (error as Error).message }, { status: 500 });
  }
});
