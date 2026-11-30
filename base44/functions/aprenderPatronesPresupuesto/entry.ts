import { createClientFromRequest } from 'npm:@base44/sdk@0.8.54';
import { ROLES_APRENDIZAJE, construirPatrones } from '../../shared/aprendizajePresupuesto.ts';

/**
 * aprenderPatronesPresupuesto
 * Lee el histórico de presupuestos y deriva patrones de partida (descripción,
 * unidad, frecuencia y precios). Los presupuestos se leen con el token del
 * usuario, de modo que las reglas de acceso deciden qué histórico se aprende.
 * Nunca toca un presupuesto: solo escribe la tabla de patrones.
 */
export default async function (req: Request) {
  try {
    const base44 = createClientFromRequest(req);
    const user = await base44.auth.me().catch((e: any) => (e.status === 401 ? null : Promise.reject(e)));
    if (!user) return Response.json({ error: 'Unauthorized' }, { status: 401 });
    if (!ROLES_APRENDIZAJE.includes(user.role)) {
      return Response.json({ error: 'No tienes acceso al aprendizaje de presupuestos' }, { status: 403 });
    }

    const body = await req.json().catch(() => ({}));
    const limite = Math.min(Math.max(Number(body?.limite) || 300, 20), 500);

    const presupuestos = await base44.entities.Presupuesto.list('-fecha', limite);
    const { patrones, lineasLeidas, recortados } = construirPatrones(presupuestos);

    const existentes = await base44.entities.PatronPresupuesto.list('-veces_aparece', 2000);
    const porClave = new Map<string, any>(existentes.map((p: any) => [p.clave, p]));
    const ahora = new Date().toISOString();

    const nuevos: any[] = [];
    const cambios: any[] = [];
    let omitidos = 0;

    for (const patron of patrones) {
      const previo = porClave.get(patron.clave);
      if (!previo) {
        nuevos.push({ ...patron, generado_en: ahora });
        continue;
      }
      // La decisión humana manda: un patrón descartado no se reactiva solo.
      if (previo.estado_revision === 'descartado') {
        omitidos += 1;
        continue;
      }
      cambios.push({
        id: previo.id,
        ...patron,
        estado_revision: previo.estado_revision || 'pendiente',
        revisado_por: previo.revisado_por || '',
        revisado_en: previo.revisado_en || null,
        nota_revision: previo.nota_revision || '',
        activo: previo.activo !== false,
        generado_en: ahora,
      });
    }

    for (let i = 0; i < nuevos.length; i += 200) {
      await base44.entities.PatronPresupuesto.bulkCreate(nuevos.slice(i, i + 200));
    }
    for (let i = 0; i < cambios.length; i += 200) {
      await base44.entities.PatronPresupuesto.bulkUpdate(cambios.slice(i, i + 200));
    }

    const conPrecio = patrones.filter((p: any) => (p.precio_muestra || 0) > 0).length;
    const confianzaMedia = patrones.length
      ? Math.round((patrones.reduce((a: number, p: any) => a + (p.confianza || 0), 0) / patrones.length) * 100) / 100
      : 0;

    return Response.json({
      presupuestos: presupuestos.length,
      lineas: lineasLeidas,
      patrones: patrones.length,
      creados: nuevos.length,
      actualizados: cambios.length,
      omitidos,
      recortados,
      con_precio: conPrecio,
      confianza_media: confianzaMedia,
    });
  } catch (error: any) {
    return Response.json({ error: error.message }, { status: 500 });
  }
}