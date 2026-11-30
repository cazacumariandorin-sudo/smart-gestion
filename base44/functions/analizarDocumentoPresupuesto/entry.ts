import { createClientFromRequest } from 'npm:@base44/sdk@0.8.54';
import * as XLSX from 'npm:xlsx@0.18.5';
import {
  ROLES_APRENDIZAJE,
  MAX_LINEAS_ANALISIS,
  detectarTipoDocumento,
  normalizarLineasExtraidas,
  normalizarUnidad,
  vincularPatrones,
  analizarLineas,
} from '../../shared/aprendizajePresupuesto.ts';

/**
 * analizarDocumentoPresupuesto
 * Lee un documento de presupuesto y devuelve sus líneas con lo que no consta
 * marcado como desconocido, más los hallazgos con su evidencia.
 *
 *  - Excel: lectura DETERMINISTA de las celdas (sin IA). Copia lo que hay,
 *    hoja por hoja, y no puede inventar precios ni cantidades.
 *  - PDF: lectura con IA sobre el documento, con la regla de no rellenar
 *    ningún dato que no esté impreso.
 *
 * PDF y Excel se guardan como análisis separados. No crea ni modifica presupuestos.
 */

const ESQUEMA = {
  type: 'object',
  properties: {
    resumen: { type: 'string', description: 'Qué contiene el documento y qué se ha podido leer' },
    lineas: {
      type: 'array',
      description: 'Todas las filas del documento en su orden original',
      items: {
        type: 'object',
        properties: {
          tipo_fila: {
            type: 'string',
            enum: ['partida', 'capitulo', 'subcapitulo', 'nota'],
            description: 'partida = línea valorable; capitulo/subcapitulo = fila de agrupación; nota = comentario sin importe',
          },
          capitulo: { type: 'string' },
          subcapitulo: { type: 'string' },
          codigo: { type: 'string', description: 'Código de la partida tal como figura (TOE001, HFC33-CGP, 14.01…). Vacío si no hay' },
          unidad: { type: 'string', description: 'Unidad literal del documento. Vacío si no figura' },
          descripcion: { type: 'string', description: 'Texto literal de la descripción, sin inventar nada' },
          cantidad: { type: 'number', description: 'Cantidad SOLO si figura; si no figura, 0' },
          cantidad_detectada: { type: 'boolean', description: 'true SOLO si la cantidad está impresa' },
          precio_unitario: { type: 'number', description: 'Precio unitario SOLO si figura; si la columna está vacía, 0' },
          precio_detectado: { type: 'boolean', description: 'true SOLO si el documento imprime un precio unitario' },
          importe: { type: 'number', description: 'Importe SOLO si figura impreso; si no, 0' },
          importe_detectado: { type: 'boolean', description: 'true SOLO si el documento imprime el importe' },
          medicion: { type: 'string' },
          observaciones: { type: 'string', description: 'Observaciones impresas para esa fila (por ejemplo NO OFERTAR)' },
        },
        required: ['tipo_fila', 'descripcion'],
      },
    },
    total_documento: { type: 'number', description: 'Total impreso; 0 si no figura' },
    total_detectado: { type: 'boolean', description: 'true SOLO si el documento imprime un total' },
    supuestos: { type: 'array', items: { type: 'string' } },
    datos_no_disponibles: { type: 'array', items: { type: 'string' } },
    confianza: { type: 'number' },
  },
  required: ['lineas'],
};

const PROMPT_PDF = `Analiza el PDF adjunto: es un presupuesto y mediciones de obra (partidas enviadas por el cliente o por otro técnico).

Reglas obligatorias:
- Extrae LITERALMENTE lo que figura. No inventes partidas, cantidades, precios ni descripciones.
- Recorre TODAS las páginas y todos los capítulos, no solo los primeros.
- Una fila por cada línea del documento, en el mismo orden.
- tipo_fila: "capitulo" y "subcapitulo" para las filas de agrupación (por ejemplo "14" o "14.01"); "nota" para comentarios sin importe; "partida" para toda línea de trabajo o suministro valorable.
- cantidad_detectada, precio_detectado e importe_detectado: pon true SOLO si ese dato está impreso en el documento. Si una columna está vacía, el dato es DESCONOCIDO: devuelve 0 y marca false. NUNCA rellenes un precio ni una cantidad que no estén escritos, aunque parezca que deberían estar.
- Si el documento imprime un importe que no coincide con cantidad × precio, devuélvelo tal cual: no lo corrijas.
- Si una descripción continúa en líneas siguientes, únela en una sola partida.
- No incluyas como partidas las filas de subtotal, base imponible, IVA ni total.
- Copia en "observaciones" cualquier nota impresa en la fila (por ejemplo "NO OFERTAR", "opcional", "a justificar").
- En "supuestos" explica cada decisión de interpretación; en "datos_no_disponibles" lo que no se puede saber.
- confianza: tu seguridad global en la lectura (0-1).`;

const norm = (v: any): string => String(v ?? '')
  .toUpperCase()
  .normalize('NFD')
  .replace(/[\u0300-\u036f]/g, '')
  .replace(/\s+/g, ' ')
  .trim();

const ALIAS: Record<string, string[]> = {
  capitulo: ['CAPITULO'],
  subcapitulo: ['SUBCAPITULO'],
  codigo: ['CODIGO', 'REFERENCIA', 'REF'],
  unidad: ['UD', 'UNIDAD', 'UDS'],
  resumen: ['RESUMEN'],
  descripcion: ['DESCRIPCION', 'CONCEPTO', 'TEXTO'],
  cantidad: ['CANTIDAD', 'CANT'],
  precio: ['PRECIO UNIT', 'PRECIO UNITARIO', 'PRECIO'],
  importe: ['IMPORTE', 'TOTAL'],
  medicion: ['MEDICION', 'DESGLOSE'],
  observaciones: ['OBSERVACIONES', 'OBSERVACION'],
};

const MAPA_TOTALES = /^(TOTAL|SUBTOTAL|SUMA|BASE IMPONIBLE|IVA|TOTAL CAPITULO|TOTAL PRESUPUESTO)/i;

function mapearCabecera(fila: any[]): Record<string, number> | null {
  if (!Array.isArray(fila)) return null;
  const mapa: Record<string, number> = {};
  fila.forEach((celda, indice) => {
    const texto = norm(celda);
    if (!texto) return;
    for (const [campo, alias] of Object.entries(ALIAS)) {
      if (mapa[campo] !== undefined) continue;
      if (alias.some((a) => texto === a || texto.startsWith(a))) {
        mapa[campo] = indice;
        return;
      }
    }
  });
  return Object.keys(mapa).length >= 2 ? mapa : null;
}

function aNumero(v: any): number | null {
  if (v === null || v === undefined || v === '') return null;
  if (typeof v === 'number') return Number.isFinite(v) ? v : null;
  const s = String(v).replace(/\s/g, '').replace(/\.(?=\d{3}(\D|$))/g, '').replace(',', '.');
  const n = Number(s.replace(/[^\d.\-]/g, ''));
  return Number.isFinite(n) ? n : null;
}

const txt = (v: any): string => (v === null || v === undefined ? '' : String(v).trim());

/** Convierte las filas de una hoja en líneas de presupuesto (determinista). */
function lineasDesdeHoja(filas: any[][]) {
  let cabecera: Record<string, number> | null = null;
  let indiceCabecera = -1;
  for (let i = 0; i < Math.min(filas.length, 30); i += 1) {
    const mapa = mapearCabecera(filas[i]);
    if (mapa) { cabecera = mapa; indiceCabecera = i; break; }
  }
  if (!cabecera) return null;

  const lineas: any[] = [];
  const notas: { codigo: string; nota: string }[] = [];
  let capituloActual = '';
  let subcapituloActual = '';

  for (let i = indiceCabecera + 1; i < filas.length; i += 1) {
    const fila = filas[i] || [];
    const celda = (campo: string) => (cabecera![campo] !== undefined ? fila[cabecera![campo]] : null);

    const codigo = txt(celda('codigo'));
    const descripcion = txt(celda('descripcion')) || txt(celda('resumen'));
    const observaciones = txt(celda('observaciones'));
    if (!descripcion && !codigo) continue;
    if (MAPA_TOTALES.test(descripcion) || MAPA_TOTALES.test(txt(celda('resumen')))) continue;

    const cantidad = aNumero(celda('cantidad'));
    const precio = aNumero(celda('precio'));
    const importe = aNumero(celda('importe'));

    const esCapitulo = (/^\d{1,2}$/.test(codigo) || /^CAPITULO\b/i.test(descripcion)) && cantidad === null && precio === null;
    const esSubcapitulo = (/^\d{1,2}\.\d{1,3}$/.test(codigo) || /^SUBCAPITULO\b/i.test(descripcion)) && cantidad === null && precio === null;

    if (esCapitulo) {
      capituloActual = txt(celda('capitulo')) || descripcion || codigo;
      subcapituloActual = '';
      lineas.push({
        tipo_fila: 'capitulo',
        capitulo: capituloActual,
        subcapitulo: '',
        codigo,
        unidad: 'ud',
        descripcion,
        cantidad: null, cantidad_detectada: false,
        precio_unitario: null, precio_detectado: false,
        importe: null, importe_detectado: false,
        medicion: '', observaciones, incidencias: [], patron: null,
      });
      continue;
    }

    if (esSubcapitulo) {
      subcapituloActual = txt(celda('subcapitulo')) || descripcion || codigo;
      lineas.push({
        tipo_fila: 'subcapitulo',
        capitulo: txt(celda('capitulo')) || capituloActual,
        subcapitulo: subcapituloActual,
        codigo,
        unidad: 'ud',
        descripcion,
        cantidad: null, cantidad_detectada: false,
        precio_unitario: null, precio_detectado: false,
        importe: null, importe_detectado: false,
        medicion: '', observaciones, incidencias: [], patron: null,
      });
      continue;
    }

    // Sin descripción ni cantidad ni precio: es una nota suelta de la hoja.
    if (!descripcion) {
      if (codigo && observaciones) notas.push({ codigo, nota: observaciones });
      continue;
    }

    lineas.push({
      tipo_fila: 'partida',
      capitulo: txt(celda('capitulo')) || capituloActual,
      subcapitulo: txt(celda('subcapitulo')) || subcapituloActual,
      codigo,
      unidad: normalizarUnidad(celda('unidad')),
      descripcion,
      cantidad: cantidad,
      cantidad_detectada: cantidad !== null,
      precio_unitario: precio,
      precio_detectado: precio !== null,
      importe: importe,
      importe_detectado: importe !== null,
      medicion: txt(celda('medicion')),
      observaciones,
      incidencias: [],
      patron: null,
    });
  }

  return { lineas, notas };
}

/** Lee el libro completo: hojas, líneas y notas de revisión por código. */
function leerLibro(bytes: Uint8Array) {
  const libro = XLSX.read(bytes, { type: 'array' });
  const hojas: any[] = [];
  const porHoja: { nombre: string; lineas: any[]; partidas: number }[] = [];
  const notasPorCodigo = new Map<string, string[]>();

  for (const nombre of libro.SheetNames) {
    const hoja = libro.Sheets[nombre];
    if (!hoja) continue;
    const filas = XLSX.utils.sheet_to_json(hoja, { header: 1, blankrows: false, raw: true, defval: null }) as any[][];
    const resultado = lineasDesdeHoja(filas);
    const lineas = resultado?.lineas || [];
    const partidas = lineas.filter((l) => l.tipo_fila === 'partida').length;

    (resultado?.notas || []).forEach((n) => {
      const lista = notasPorCodigo.get(n.codigo.toUpperCase()) || [];
      lista.push(n.nota);
      notasPorCodigo.set(n.codigo.toUpperCase(), lista);
    });

    hojas.push({ nombre, filas: filas.length, usada: false });
    if (partidas > 0) porHoja.push({ nombre, lineas, partidas });
  }

  // Las hojas se solapan (una formateada y otra limpia): manda la de más partidas
  // y del resto solo se añaden partidas que no estén ya por código.
  porHoja.sort((a, b) => b.partidas - a.partidas);
  const codigos = new Set<string>();
  const lineas: any[] = [];

  porHoja.forEach((hoja, posicion) => {
    let anadidas = 0;
    for (const linea of hoja.lineas) {
      if (linea.tipo_fila === 'partida') {
        const clave = (linea.codigo || linea.descripcion).toUpperCase();
        if (posicion > 0 && codigos.has(clave)) continue;
        codigos.add(clave);
      } else if (posicion > 0) {
        continue;
      }
      if (lineas.length >= MAX_LINEAS_ANALISIS) break;
      lineas.push(linea);
      if (linea.tipo_fila === 'partida') anadidas += 1;
    }
    const registro = hojas.find((h) => h.nombre === hoja.nombre);
    if (registro) registro.usada = anadidas > 0;
  });

  // Notas de la hoja de revisión sobre partidas concretas.
  for (const linea of lineas) {
    if (linea.tipo_fila !== 'partida' || !linea.codigo) continue;
    const notas = notasPorCodigo.get(linea.codigo.toUpperCase()) || [];
    const yaPuestas = [linea.observaciones].filter(Boolean);
    // La misma nota puede estar en dos hojas: no se repite.
    const nuevas = notas.filter((n) => n && !yaPuestas.some((e) => e.includes(n) || n.includes(e)));
    if (nuevas.length) linea.observaciones = [...yaPuestas, ...nuevas].join(' · ');
  }

  return { lineas, hojas };
}

function comoObjeto(respuesta: any) {
  let datos = respuesta;
  if (typeof datos === 'string') {
    try { datos = JSON.parse(datos); } catch { datos = null; }
  }
  if (datos && typeof datos === 'object' && datos.output && typeof datos.output === 'object') datos = datos.output;
  return datos && typeof datos === 'object' ? datos : null;
}

export default async function (req: Request) {
  try {
    const base44 = createClientFromRequest(req);
    const user = await base44.auth.me().catch((e: any) => (e.status === 401 ? null : Promise.reject(e)));
    if (!user) return Response.json({ error: 'Unauthorized' }, { status: 401 });
    if (!ROLES_APRENDIZAJE.includes(user.role)) {
      return Response.json({ error: 'No tienes acceso al análisis de presupuestos' }, { status: 403 });
    }

    const body = await req.json().catch(() => ({}));
    const fileUrl = String(body?.file_url || '').trim();
    const nombre = String(body?.file_name || '').trim();
    if (!fileUrl) return Response.json({ error: 'file_url requerido' }, { status: 400 });

    const tipo = detectarTipoDocumento(nombre, body?.file_tipo);
    if (tipo === 'otro') return Response.json({ error: 'Solo se pueden analizar documentos PDF o Excel' }, { status: 400 });

    let lineasBase: any[] = [];
    let hojas: any[] = [];
    let resumen = '';
    let supuestos: string[] = [];
    let datosNoDisponibles: string[] = [];
    let confianza = 0;
    let totalDocumento: number | null = null;

    if (tipo === 'excel') {
      const respuesta = await fetch(fileUrl, { signal: AbortSignal.timeout(30000) });
      if (!respuesta.ok) return Response.json({ error: 'No se pudo descargar el libro' }, { status: 400 });
      const bytes = new Uint8Array(await respuesta.arrayBuffer());
      const lectura = leerLibro(bytes);
      lineasBase = lectura.lineas;
      hojas = lectura.hojas;

      const partidas = lineasBase.filter((l) => l.tipo_fila === 'partida');
      resumen = `Lectura directa de ${lectura.hojas.length} hoja(s): ${partidas.length} partidas. Cada celda se copia tal cual, sin interpretación.`;
      supuestos = ['Las celdas se leen por su cabecera (código, unidad, descripción, cantidad, precio, importe), no por su posición.'];
      if (partidas.length && partidas.every((l) => l.precio_unitario === null)) {
        datosNoDisponibles.push('El libro no imprime precios unitarios: no se ha supuesto ninguno.');
      }
      if (partidas.length && partidas.every((l) => l.cantidad === null)) {
        datosNoDisponibles.push('El libro no imprime cantidades.');
      }
      confianza = 1;
    } else {
      const respuesta = await base44.integrations.Core.InvokeLLM({
        prompt: `${PROMPT_PDF}\n\nArchivo: ${nombre || 'documento'}`,
        file_urls: [fileUrl],
        response_json_schema: ESQUEMA,
      });
      const datos = comoObjeto(respuesta);
      if (!datos) return Response.json({ error: 'La IA no devolvió datos del documento' }, { status: 422 });
      lineasBase = normalizarLineasExtraidas(datos.lineas);
      resumen = String(datos.resumen || '').trim();
      supuestos = Array.isArray(datos.supuestos) ? datos.supuestos : [];
      datosNoDisponibles = Array.isArray(datos.datos_no_disponibles) ? datos.datos_no_disponibles : [];
      confianza = Number(datos.confianza) || 0;
      totalDocumento = datos.total_detectado === true && Number.isFinite(Number(datos.total_documento))
        ? Number(datos.total_documento)
        : null;
    }

    if (!lineasBase.length) {
      return Response.json({ error: 'El documento no contiene líneas de presupuesto legibles' }, { status: 422 });
    }

    const patrones = await base44.entities.PatronPresupuesto.list('-veces_aparece', 2000).catch(() => []);
    const mapaPatrones = new Map<string, any>(patrones.map((p: any) => [p.clave, p]));
    const lineas = vincularPatrones(lineasBase, mapaPatrones);

    const { hallazgos, totales } = analizarLineas(lineas, { totalDocumento });

    const analisis = await base44.entities.AnalisisPresupuestoDocumento.create({
      tipo_documento: tipo,
      archivo_nombre: nombre,
      archivo_url: fileUrl,
      archivo_tipo: String(body?.file_tipo || ''),
      hojas,
      lineas,
      hallazgos,
      totales,
      resumen,
      supuestos,
      datos_no_disponibles: datosNoDisponibles,
      confianza,
      estado: 'borrador',
      patrones_guardados: 0,
      generado_por: user.email || '',
      generado_por_nombre: user.full_name || '',
      generado_en: new Date().toISOString(),
    });

    return Response.json({ analisis });
  } catch (error: any) {
    return Response.json({ error: error.message }, { status: 500 });
  }
}