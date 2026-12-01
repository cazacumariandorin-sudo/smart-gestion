import { createClientFromRequest } from 'npm:@base44/sdk@0.8.54';

// Análisis de un extracto bancario cargado.
// 1) Extrae los movimientos del archivo (CSV, Excel o PDF) de forma determinista.
// 2) Propone a qué nómina, factura o ticket corresponde cada movimiento.
// Ninguna coincidencia se da por buena: todas quedan pendientes de revisión humana.
// En extractos privados de un técnico se proponen además los pagos recuperables.

const ROLES_EMPRESA = ['admin', 'propietario', 'gerencia', 'administracion', 'contabilidad', 'director_comercial'];
const ROLES_TECNICO = ['técnico', 'operario', 'jefe_obra'];
const MAX_MOVIMIENTOS_IA = 40;

const ESQUEMA_EXTRACTO = {
  type: 'object',
  properties: {
    banco: { type: 'string' },
    cuenta_enmascarada: { type: 'string' },
    titular: { type: 'string' },
    periodo_desde: { type: 'string' },
    periodo_hasta: { type: 'string' },
    movimientos: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          fecha: { type: 'string' },
          concepto: { type: 'string' },
          contraparte: { type: 'string' },
          referencia: { type: 'string' },
          importe: { type: 'number' },
          signo: { type: 'string', enum: ['cargo', 'abono'] },
        },
        required: ['fecha', 'importe', 'signo'],
      },
    },
  },
  required: ['movimientos'],
};

const ESQUEMA_CONCILIACION = {
  type: 'object',
  properties: {
    asignaciones: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          indice: { type: 'number' },
          tipo_registro: { type: 'string', enum: ['nomina', 'factura', 'ticket', 'gasto', 'ninguna'] },
          registro_id: { type: 'string' },
          confianza: { type: 'number' },
          evidencia: { type: 'array', items: { type: 'string' } },
          motivo: { type: 'string' },
        },
        required: ['indice', 'tipo_registro', 'confianza'],
      },
    },
    resumen: { type: 'string' },
    datos_no_disponibles: { type: 'array', items: { type: 'string' } },
  },
  required: ['asignaciones'],
};

function fechaISO(valor) {
  const texto = String(valor || '').trim();
  let m = texto.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (m) return `${m[1]}-${m[2]}-${m[3]}`;
  m = texto.match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{2,4})$/);
  if (m) {
    const anio = m[3].length === 2 ? `20${m[3]}` : m[3];
    return `${anio}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`;
  }
  return '';
}

function dinero(valor) {
  if (typeof valor === 'number') return Math.abs(valor);
  const limpio = String(valor || '')
    .replace(/[^\d,.-]/g, '')
    .replace(/\.(?=\d{3}(\D|$))/g, '')
    .replace(',', '.');
  const n = Number(limpio);
  return Number.isFinite(n) ? Math.abs(n) : 0;
}

function recortar(texto, max = 90) {
  const t = String(texto || '').replace(/\s+/g, ' ').trim();
  return t.length > max ? `${t.slice(0, max)}…` : t;
}

export default async function (req) {
  try {
    const base44 = createClientFromRequest(req);
    const user = await base44.auth.me().catch((e) => (e.status === 401 ? null : Promise.reject(e)));
    if (!user) return Response.json({ error: 'Unauthorized' }, { status: 401 });

    const body = await req.json().catch(() => ({}));
    const extractoId = body.extracto_id;
    if (!extractoId) return Response.json({ error: 'Falta el extracto' }, { status: 400 });

    const extracto = await base44.asServiceRole.entities.ExtractoBancario.get(extractoId);
    if (!extracto) return Response.json({ error: 'El extracto no existe' }, { status: 404 });

    const esPrivado = extracto.ambito === 'tecnico';
    const esGestor = ROLES_EMPRESA.includes(user.role) || user.es_propietario_global;
    if (esPrivado) {
      if (!esGestor && extracto.user_email !== user.email) {
        return Response.json({ error: 'Este extracto privado no es tuyo' }, { status: 403 });
      }
    } else if (!esGestor) {
      return Response.json({ error: 'Tu rol no puede analizar extractos de empresa' }, { status: 403 });
    }
    if (!extracto.archivo_url) {
      return Response.json({ error: 'El extracto no tiene archivo' }, { status: 400 });
    }

    const empresaId = extracto.empresa_id || user.data?.empresa_id || '';
    const empresaNombre = extracto.empresa_nombre || user.data?.empresa_nombre || '';

    await base44.asServiceRole.entities.ExtractoBancario.update(extractoId, { estado: 'analizando', error: '' });

    // 1) Movimientos del archivo, sin interpretación.
    const extraido = await base44.asServiceRole.integrations.Core.ExtractDataFromUploadedFile({
      file_url: extracto.archivo_url,
      json_schema: ESQUEMA_EXTRACTO,
    });

    const crudos = Array.isArray(extraido?.output?.movimientos)
      ? extraido.output.movimientos
      : Array.isArray(extraido?.output) ? extraido.output : [];

    const movimientos = crudos
      .map((m) => ({
        fecha: fechaISO(m.fecha || m.fecha_valor || m.fecha_operacion),
        concepto: String(m.concepto || m.descripcion || '').trim(),
        contraparte: String(m.contraparte || m.beneficiario || '').trim(),
        referencia: String(m.referencia || m.documento || '').trim(),
        importe: dinero(m.importe ?? m.amount ?? m.cantidad),
        signo: (String(m.signo || '').toLowerCase() === 'abono' || /abono|ingreso|entrada/i.test(String(m.signo || m.tipo || '')))
          ? 'abono' : 'cargo',
      }))
      .filter((m) => m.fecha && m.importe > 0);

    if (movimientos.length === 0) {
      await base44.asServiceRole.entities.ExtractoBancario.update(extractoId, {
        estado: 'error',
        error: 'No se han encontrado movimientos en el archivo. Revisa que el extracto tenga fecha, concepto e importe.',
      });
      return Response.json({ error: 'No se han encontrado movimientos en el archivo' }, { status: 422 });
    }

    // 2) Registros candidatos para conciliar.
    let nominas = [];
    let gastos = [];
    let facturas = [];

    if (!esPrivado) {
      const [resNominas, resGastos, resFacturas] = await Promise.all([
        base44.asServiceRole.entities.Nomina.filter({}, { sort: '-created_date', limit: 300 }).catch(() => ({ items: [] })),
        base44.asServiceRole.entities.RegistroGasto.filter({}, { sort: '-fecha_documento', limit: 300 }).catch(() => ({ items: [] })),
        base44.asServiceRole.entities.FacturaBorrador.filter({}, { sort: '-created_date', limit: 200 }).catch(() => ({ items: [] })),
      ]);
      nominas = resNominas.items || [];
      gastos = resGastos.items || [];
      facturas = resFacturas.items || [];
    } else {
      // Solo los gastos propios del trabajador.
      const operario = (await base44.asServiceRole.entities.Operario
        .filter({ user_email: extracto.user_email }, { limit: 1 })
        .catch(() => ({ items: [] }))).items?.[0];
      if (operario) {
        const res = await base44.asServiceRole.entities.RegistroGasto
          .filter({ operario_id: operario.id }, { sort: '-fecha_documento', limit: 300 })
          .catch(() => ({ items: [] }));
        gastos = res.items || [];
      }
    }

    const candidatos = [
      ...nominas.map((n) => ({
        id: n.id,
        tipo: 'nomina',
        texto: `Nómina ${n.operario_name || n.operario_user_email || ''} ${n.periodo || ''} ${n.anio || ''} · líquido ${n.liquido_percibir ?? '?'} € · pago ${n.estado_pago || '?'}`,
        importe: Number(n.liquido_percibir) || 0,
        fecha: '',
        nombre: n.operario_name || '',
      })),
      ...gastos.map((g) => ({
        id: g.id,
        tipo: 'gasto',
        texto: `Gasto ${g.concepto || g.categoria || ''} · ${g.importe ?? '?'} € · ${g.fecha_documento || ''} · ${g.operario_name || ''} · estado ${g.estado || '?'}`,
        importe: Number(g.importe) || 0,
        fecha: g.fecha_documento || '',
        nombre: g.operario_name || '',
      })),
      ...facturas.map((f) => ({
        id: f.id,
        tipo: 'factura',
        texto: `Factura ${f.codigo_registro || ''} · ${f.cliente_name || ''} · total ${f.total_con_iva ?? f.base_imponible ?? '?'} €`,
        importe: Number(f.total_con_iva ?? f.base_imponible) || 0,
        fecha: f.fecha || '',
        nombre: f.cliente_name || '',
      })),
    ];

    // 3) Propuesta de conciliación con IA sobre los movimientos y los candidatos.
    const lote = movimientos.slice(0, MAX_MOVIMIENTOS_IA);
    let propuestas = [];
    let resumen = '';
    let noDisponibles = [];

    if (candidatos.length > 0) {
      const prompt = [
        esPrivado
          ? 'Eres un asistente contable. Analizas el extracto bancario PRIVADO de un trabajador para localizar pagos suyos que la empresa debe devolverle.'
          : 'Eres un asistente contable de una empresa de instalaciones. Analizas su extracto bancario para conciliar pagos con nóminas, facturas y tickets.',
        '',
        'MOVIMIENTOS DEL EXTRACTO (índice · fecha · signo · importe · concepto · contraparte):',
        ...lote.map((m, i) => `${i} · ${m.fecha} · ${m.signo} · ${m.importe.toFixed(2)} € · ${recortar(m.concepto)} · ${recortar(m.contraparte, 40)}`),
        '',
        'REGISTROS DE LA APP (id · tipo · descripción):',
        ...candidatos.slice(0, 120).map((c) => `${c.id} · ${c.tipo} · ${recortar(c.texto, 120)}`),
        '',
        'REGLAS:',
        '1. Propón un registro solo si el importe coincide (margen del 2 %) y la fecha es compatible (el pago no puede ser anterior al documento por más de 2 días).',
        '2. Si el concepto menciona nómina y hay una nómina del mismo importe, priorízala.',
        '3. Si no hay coincidencia razonable, devuelve tipo_registro "ninguna" y explica por qué en motivo.',
        '4. No inventes registros: usa solo ids de la lista.',
        '5. confianza entre 0 y 1. La evidencia son datos concretos (importe, fecha, nombre, número de documento).',
        esPrivado ? '6. tipo_registro debe ser "gasto" cuando el cargo corresponde a un gasto propio del trabajador.' : '',
      ].filter(Boolean).join('\n');

      const ia = await base44.asServiceRole.integrations.Core.InvokeLLM({
        prompt,
        response_json_schema: ESQUEMA_CONCILIACION,
      });

      propuestas = Array.isArray(ia?.asignaciones) ? ia.asignaciones : [];
      resumen = String(ia?.resumen || '').trim();
      noDisponibles = Array.isArray(ia?.datos_no_disponibles) ? ia.datos_no_disponibles : [];
    } else {
      resumen = esPrivado
        ? 'No hay gastos propios con los que comparar los movimientos.'
        : 'No hay nóminas, facturas ni tickets con los que comparar los movimientos.';
      noDisponibles = ['No hay registros candidatos en la app para este periodo.'];
    }

    // 4) Guardar movimientos con su propuesta.
    const porIndice = new Map();
    propuestas.forEach((p) => porIndice.set(Number(p.indice), p));

    const registros = movimientos.map((m, i) => {
      const p = porIndice.get(i);
      const candidato = p?.registro_id ? candidatos.find((c) => c.id === p.registro_id) : null;
      const tipo = ['nomina', 'factura', 'ticket', 'gasto'].includes(p?.tipo_registro) ? p.tipo_registro : 'ninguna';
      const confianza = Math.max(0, Math.min(1, Number(p?.confianza) || 0));
      const utilizable = tipo !== 'ninguna' && !!candidato;

      return {
        extracto_id: extractoId,
        ambito: esPrivado ? 'tecnico' : 'empresa',
        fecha: m.fecha,
        concepto: m.concepto,
        contraparte: m.contraparte,
        referencia: m.referencia,
        importe: m.importe,
        signo: m.signo,
        propuesta: {
          tipo_registro: utilizable ? tipo : 'ninguna',
          registro_id: utilizable ? candidato.id : '',
          etiqueta: utilizable ? recortar(candidato.texto, 140) : '',
          confianza: utilizable ? confianza : 0,
          evidencia: utilizable && Array.isArray(p?.evidencia) ? p.evidencia.slice(0, 5).map(String) : [],
          motivo: String(p?.motivo || (utilizable ? '' : 'Sin coincidencia con los registros de la app')),
        },
        estado: 'pendiente',
        recuperable: esPrivado && utilizable && m.signo === 'cargo' && confianza >= 0.5,
        empresa_id: empresaId,
        user_email: esPrivado ? extracto.user_email : '',
      };
    });

    await base44.asServiceRole.entities.MovimientoBancario.bulkCreate(registros);

    const propuestos = registros.filter((r) => r.propuesta.tipo_registro !== 'ninguna').length;
    const recuperables = registros.filter((r) => r.recuperable).length;

    await base44.asServiceRole.entities.ExtractoBancario.update(extractoId, {
      estado: 'revision',
      banco: String(extraido?.output?.banco || extracto.banco || ''),
      cuenta_enmascarada: String(extraido?.output?.cuenta_enmascarada || ''),
      titular_nombre: String(extraido?.output?.titular || ''),
      periodo_desde: fechaISO(extraido?.output?.periodo_desde) || movimientos[0]?.fecha || '',
      periodo_hasta: fechaISO(extraido?.output?.periodo_hasta) || movimientos[movimientos.length - 1]?.fecha || '',
      movimientos_total: registros.length,
      movimientos_propuestos: propuestos,
      resumen: resumen || `${registros.length} movimiento(s) leídos · ${propuestos} con coincidencia propuesta.`,
      datos_no_disponibles: noDisponibles,
      error: '',
    });

    return Response.json({
      movimientos: registros.length,
      propuestos,
      recuperables,
      resumen,
      datos_no_disponibles: noDisponibles,
    });
  } catch (error) {
    return Response.json({ error: error.message || 'No se pudo analizar el extracto' }, { status: 500 });
  }
}