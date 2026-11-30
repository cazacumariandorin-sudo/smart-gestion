/**
 * aprendizajePresupuesto — reglas puras del aprendizaje de presupuestos.
 *
 * Dos piezas, sin dependencias de la plataforma:
 *  1. construirPatrones(): deriva patrones de partida del histórico de presupuestos
 *     (descripción normalizada, unidad, frecuencia y estadística de precios).
 *  2. normalizarLineasExtraidas() + analizarLineas(): deja las líneas de un
 *     documento en forma comparable y emite hallazgos con evidencia.
 *
 * Principios:
 *  - Lo que el documento no indica es DESCONOCIDO (null), nunca cero.
 *  - No se corrige ningún dato en silencio: cada incoherencia se reporta.
 *  - Nada se da por confirmado: los hallazgos y patrones nacen "pendiente".
 */

export const ROLES_APRENDIZAJE = ['admin', 'propietario', 'gerencia', 'administracion', 'director_comercial', 'ingeniero'];

/** Tope de líneas que se aceptan de un documento (evita respuestas gigantes). */
export const MAX_LINEAS_ANALISIS = 400;
/** Tope de patrones que se guardan en una pasada de aprendizaje. */
export const MAX_PATRONES = 1500;

const UNIDADES: Record<string, string> = {
  'm2': 'm2', 'm²': 'm2', 'm3': 'm3', 'm³': 'm3', 'ml': 'ml', 'm': 'm', 'ud': 'ud', 'uds': 'ud', 'u': 'ud',
  'kg': 'kg', 'h': 'h', 'pa': 'pa', 'dia': 'día', 'día': 'día', 'mes': 'mes', 'global': 'pa', 'jgo': 'jgo',
};

const MARCA_NO_OFERTAR = /(NO\s+OFERTAR|NO\s+SE\s+OFERTA|NO\s+INCLUID[OA]\s+EN|EXCLUID[OA]\s+(DEL?|DE\s+LA)\s+PRESUPUESTO|FUERA\s+DE\s+PRESUPUESTO)/i;
/** Avisos que el propio documento deja escritos sobre una partida. */
const MARCA_REVISION = /(REVISAR|VERIFICAR|POSIBLE\s+ERROR|POSIBLE\s+SOLAPE|DUDOSO|COMPROBAR|CONFIRMAR|CORREGIR)/i;

export const redondear = (n: number, decimales = 2): number => {
  const f = 10 ** decimales;
  return Math.round((Number(n) || 0) * f) / f;
};

/** Texto normalizado para comparar: mayúsculas, sin acentos ni signos. */
export function normalizarTexto(valor: unknown): string {
  return String(valor ?? '')
    .toUpperCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^A-Z0-9]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function normalizarUnidad(unidad: unknown): string {
  const s = String(unidad ?? '').toLowerCase().replace(/[.\s]/g, '');
  return UNIDADES[s] || s || 'ud';
}

/** Clave de coincidencia de una partida: descripción normalizada + unidad. */
export function clavePatron(descripcion: unknown, unidad: unknown): string {
  const base = normalizarTexto(descripcion).slice(0, 100);
  if (!base) return '';
  return `${base}|${normalizarUnidad(unidad)}`;
}

export function detectarTipoDocumento(nombre: unknown, mime: unknown): 'pdf' | 'excel' | 'otro' {
  const n = String(nombre ?? '').toLowerCase();
  const m = String(mime ?? '').toLowerCase();
  if (n.endsWith('.pdf') || m.includes('pdf')) return 'pdf';
  if (/\.(xlsx|xlsm|xls|csv)$/.test(n) || m.includes('spreadsheet') || m.includes('excel') || m.includes('csv')) return 'excel';
  return 'otro';
}

function numeroONull(valor: unknown): number | null {
  if (valor === null || valor === undefined || valor === '') return null;
  if (typeof valor === 'number') return Number.isFinite(valor) ? valor : null;
  const limpio = String(valor).replace(/\s/g, '').replace(/\.(?=\d{3}(\D|$))/g, '').replace(',', '.');
  const n = Number(limpio);
  return Number.isFinite(n) ? n : null;
}

const texto = (v: unknown): string => String(v ?? '').trim();

function confianzaPatron(veces: number, muestrasPrecio: number, variabilidad: number): number {
  let base = veces >= 5 ? 0.9 : veces >= 3 ? 0.7 : veces === 2 ? 0.5 : 0.3;
  if (muestrasPrecio === 0) base -= 0.1;
  if (variabilidad > 0.5) base -= 0.2;
  else if (variabilidad > 0.25) base -= 0.1;
  return Math.max(0.05, Math.min(1, redondear(base, 2)));
}

/**
 * Deriva patrones del histórico de presupuestos.
 * El histórico NO guarda capítulo ni código por línea: el patrón aprende
 * descripción, unidad, frecuencia y precios, y lo declara así.
 */
export function construirPatrones(presupuestos: any[], opciones: { maxPatrones?: number } = {}) {
  const max = opciones.maxPatrones ?? MAX_PATRONES;
  const mapa = new Map<string, any>();
  let lineasLeidas = 0;

  for (const presupuesto of presupuestos || []) {
    const conceptos = Array.isArray(presupuesto?.conceptos) ? presupuesto.conceptos : [];
    for (const concepto of conceptos) {
      if (!concepto || (concepto.tipo && concepto.tipo !== 'linea')) continue;
      const descripcion = texto(concepto.descripcion);
      if (!descripcion) continue;
      lineasLeidas += 1;
      const clave = clavePatron(descripcion, concepto.unidad);
      if (!clave) continue;

      const precio = numeroONull(concepto.precio_unitario);
      const precioValido = precio !== null && precio > 0 ? redondear(precio) : null;

      let entrada = mapa.get(clave);
      if (!entrada) {
        entrada = {
          clave,
          descripcion_normalizada: normalizarTexto(descripcion).slice(0, 100),
          descripcion_display: descripcion.slice(0, 300),
          unidad: normalizarUnidad(concepto.unidad),
          veces_aparece: 0,
          precios: [] as number[],
          precio_ultimo: null as number | null,
          fuentes: [] as any[],
          clientes: [] as string[],
        };
        mapa.set(clave, entrada);
      }

      entrada.veces_aparece += 1;
      if (precioValido !== null) {
        entrada.precios.push(precioValido);
        // La lista llega ordenada por fecha descendente: el primero es el más reciente.
        if (entrada.precio_ultimo === null) entrada.precio_ultimo = precioValido;
      }

      const cliente = texto(presupuesto.cliente_name);
      if (cliente && !entrada.clientes.includes(cliente)) entrada.clientes.push(cliente);

      if (entrada.fuentes.length < 12) {
        entrada.fuentes.push({
          presupuesto_id: presupuesto.id,
          codigo_registro: texto(presupuesto.codigo_registro),
          cliente_name: cliente,
          fecha: texto(presupuesto.fecha),
          cantidad: numeroONull(concepto.cantidad),
          precio_unitario: precioValido,
        });
      }
    }
  }

  const patrones = [...mapa.values()].map((entrada) => {
    const precios: number[] = entrada.precios;
    const medio = precios.length ? redondear(precios.reduce((a, b) => a + b, 0) / precios.length) : null;
    const desviacion = precios.length > 1 && medio
      ? Math.sqrt(precios.reduce((a, b) => a + (b - medio) ** 2, 0) / precios.length)
      : 0;
    const variabilidad = medio ? desviacion / medio : 0;

    return {
      clave: entrada.clave,
      descripcion_normalizada: entrada.descripcion_normalizada,
      descripcion_display: entrada.descripcion_display,
      unidad: entrada.unidad,
      capitulo: '',
      codigo: '',
      veces_aparece: entrada.veces_aparece,
      precio_muestra: precios.length,
      precio_medio: medio,
      precio_min: precios.length ? Math.min(...precios) : null,
      precio_max: precios.length ? Math.max(...precios) : null,
      precio_ultimo: entrada.precio_ultimo,
      variabilidad: redondear(variabilidad, 3),
      fuentes: entrada.fuentes,
      clientes: entrada.clientes.slice(0, 10),
      origen: 'historico',
      confianza: confianzaPatron(entrada.veces_aparece, precios.length, variabilidad),
      estado_revision: 'pendiente',
      activo: true,
    };
  });

  patrones.sort((a, b) => b.veces_aparece - a.veces_aparece);
  return {
    patrones: patrones.slice(0, max),
    lineasLeidas,
    recortados: Math.max(0, patrones.length - max),
  };
}

/** Deja las líneas de la IA en forma comparable. Lo no indicado queda en null. */
export function normalizarLineasExtraidas(raw: any[]): any[] {
  const lista = Array.isArray(raw) ? raw.slice(0, MAX_LINEAS_ANALISIS) : [];
  const filas = ['partida', 'capitulo', 'subcapitulo', 'nota'];

  return lista.map((l) => {
    const tipoFila = filas.includes(String(l?.tipo_fila)) ? String(l.tipo_fila) : 'partida';
    const cantidadDetectada = l?.cantidad_detectada === true;
    const precioDetectado = l?.precio_detectado === true;
    const importeDetectado = l?.importe_detectado === true;

    return {
      tipo_fila: tipoFila,
      capitulo: texto(l?.capitulo),
      subcapitulo: texto(l?.subcapitulo),
      codigo: texto(l?.codigo),
      unidad: normalizarUnidad(l?.unidad),
      descripcion: texto(l?.descripcion),
      cantidad: cantidadDetectada ? numeroONull(l?.cantidad) : null,
      cantidad_detectada: cantidadDetectada,
      precio_unitario: precioDetectado ? numeroONull(l?.precio_unitario) : null,
      precio_detectado: precioDetectado,
      importe: importeDetectado ? numeroONull(l?.importe) : null,
      importe_detectado: importeDetectado,
      medicion: texto(l?.medicion),
      observaciones: texto(l?.observaciones),
      incidencias: [] as string[],
      patron: null,
    };
  }).filter((l) => l.descripcion || l.tipo_fila !== 'partida');
}

/** Compara cada partida con los patrones aprendidos y anota desviaciones. */
export function vincularPatrones(lineas: any[], patronesPorClave: Map<string, any>): any[] {
  return lineas.map((linea) => {
    if (linea.tipo_fila !== 'partida' || !linea.descripcion) return linea;
    const patron = patronesPorClave.get(clavePatron(linea.descripcion, linea.unidad));
    if (!patron) return linea;

    const desviacion = linea.precio_unitario !== null && patron.precio_medio
      ? redondear(((linea.precio_unitario - patron.precio_medio) / patron.precio_medio) * 100, 1)
      : null;

    return {
      ...linea,
      patron: {
        clave: patron.clave,
        veces: patron.veces_aparece ?? 0,
        precio_medio: patron.precio_medio ?? null,
        confianza: patron.confianza ?? 0,
        desviacion_pct: desviacion,
      },
    };
  });
}

const etiqueta = (linea: any): string => {
  const codigo = linea.codigo ? `${linea.codigo} · ` : '';
  return `${codigo}${(linea.descripcion || '').slice(0, 90)}`;
};

function hallazgo(tipo: string, severidad: string, titulo: string, detalle: string, items: { linea: any; indice: number }[], extra: string[] = []) {
  const evidencia = items.slice(0, 12).map((i) => etiqueta(i.linea)).concat(extra);
  if (items.length > 12) evidencia.push(`…y ${items.length - 12} más`);
  return {
    id: `${tipo}-${items[0]?.indice ?? 0}`,
    tipo,
    severidad,
    titulo,
    detalle,
    evidencia,
    lineas_indices: items.map((i) => i.indice),
    estado_revision: 'pendiente',
    nota_revision: '',
    revisado_por: '',
    revisado_en: null,
  };
}

/**
 * Analiza las líneas ya normalizadas y devuelve hallazgos + totales.
 * Los importes ausentes cuentan como desconocidos, no como cero.
 */
export function analizarLineas(lineas: any[], opciones: { totalDocumento?: number | null } = {}) {
  const hallazgos: any[] = [];
  const conIndice = lineas.map((linea, indice) => ({ linea, indice }));
  const partidas = conIndice.filter((i) => i.linea.tipo_fila === 'partida');

  // 1. Partidas sin precio: el documento no permite valorarlas.
  const sinPrecio = partidas.filter((i) => i.linea.precio_unitario === null);
  if (sinPrecio.length) {
    hallazgos.push(hallazgo(
      'precio_ausente', 'alta', 'Partidas sin precio',
      `${sinPrecio.length} de ${partidas.length} partidas no traen precio: el documento no permite valorarlas y no se ha supuesto ninguno.`,
      sinPrecio
    ));
  }

  // 2. Cantidad no indicada, nula o fuera de rango razonable.
  const cantidadDudosa = partidas.filter((i) => i.linea.cantidad === null || i.linea.cantidad <= 0 || i.linea.cantidad > 100000);
  if (cantidadDudosa.length) {
    hallazgos.push(hallazgo(
      'cantidad_dudosa', 'media', 'Cantidades ausentes o fuera de rango',
      `${cantidadDudosa.length} partidas no traen cantidad válida (sin cantidad, cero, negativa o desproporcionada). Revísalas antes de valorar.`,
      cantidadDudosa
    ));
  }

  // 3. Importe que no cuadra con cantidad × precio.
  const incoherentes = partidas.filter((i) => {
    const { cantidad, precio_unitario: precio, importe } = i.linea;
    if (cantidad === null || precio === null || importe === null) return false;
    return Math.abs(cantidad * precio - importe) > Math.max(0.05, Math.abs(importe) * 0.01);
  });
  if (incoherentes.length) {
    hallazgos.push(hallazgo(
      'importe_incoherente', 'alta', 'Importes que no cuadran',
      `${incoherentes.length} líneas tienen un importe distinto de cantidad × precio. Se muestran tal como figuran en el documento, sin corregirlas.`,
      incoherentes,
      incoherentes.slice(0, 12).map((i) => {
        const { cantidad, precio_unitario: p, importe } = i.linea;
        return `${i.linea.codigo || '—'}: ${cantidad} × ${p} = ${redondear(cantidad * p)} ≠ ${importe}`;
      })
    ));
  }

  // 4. Partidas repetidas (posible duplicidad o solape).
  const porClave = new Map<string, { linea: any; indice: number }[]>();
  partidas.forEach((i) => {
    const clave = clavePatron(i.linea.descripcion, i.linea.unidad);
    if (!clave) return;
    const grupo = porClave.get(clave) || [];
    grupo.push(i);
    porClave.set(clave, grupo);
  });
  const repetidas = [...porClave.entries()].filter(([, grupo]) => grupo.length > 1).slice(0, 15);
  repetidas.forEach(([, grupo], n) => {
    hallazgos.push({
      id: `duplicidad-${n}`,
      tipo: 'posible_duplicidad',
      severidad: 'media',
      titulo: 'Partida repetida',
      detalle: `«${grupo[0].linea.descripcion.slice(0, 70)}» aparece ${grupo.length} veces con la misma unidad. Puede ser un solape de medición o una duplicidad.`,
      evidencia: grupo.slice(0, 12).map((i) => etiqueta(i.linea)),
      lineas_indices: grupo.map((i) => i.indice),
      estado_revision: 'pendiente',
      nota_revision: '',
      revisado_por: '',
      revisado_en: null,
    });
  });

  // 5. Descripciones incompletas o truncadas.
  const truncadas = partidas.filter((i) => {
    const d = i.linea.descripcion.trim();
    return /(\.\.\.|…)$/.test(d) || d.length < 15;
  });
  if (truncadas.length) {
    hallazgos.push(hallazgo(
      'descripcion_incompleta', 'baja', 'Descripciones incompletas',
      `${truncadas.length} partidas tienen la descripción cortada o demasiado escueta: al ofertarlas no se sabría qué incluyen.`,
      truncadas
    ));
  }

  // 6. Partidas que el propio documento marca como no ofertables.
  // Se mira primero la observación de la fila: en una descripción técnica
  // "opcional" puede describir un accesorio, no la partida.
  const noOfertar = partidas.filter((i) => MARCA_NO_OFERTAR.test(i.linea.observaciones)
    || (i.linea.descripcion.length < 80 && MARCA_NO_OFERTAR.test(i.linea.descripcion)));
  if (noOfertar.length) {
    hallazgos.push(hallazgo(
      'no_ofertar', 'alta', 'Partidas marcadas como no ofertables',
      `${noOfertar.length} partidas el documento las excluye o no las incluye en el presupuesto. No deberían entrar en el importe ofertado sin decisión expresa.`,
      noOfertar
    ));
  }

  // 6b. Avisos que el propio autor del documento dejó escritos.
  const conNota = partidas.filter((i) => i.linea.observaciones && MARCA_REVISION.test(i.linea.observaciones));
  if (conNota.length) {
    hallazgos.push({
      id: 'nota_revision-0',
      tipo: 'nota_revision',
      severidad: 'media',
      titulo: 'Avisos del propio documento',
      detalle: `${conNota.length} partidas llevan una nota de revisión escrita en el documento. Conviene resolverla antes de ofertar.`,
      evidencia: conNota.slice(0, 12).map((i) => `${i.linea.codigo || '—'}: ${i.linea.observaciones.slice(0, 140)}`),
      lineas_indices: conNota.map((i) => i.indice),
      estado_revision: 'pendiente',
      nota_revision: '',
      revisado_por: '',
      revisado_en: null,
    });
  }

  // 7. Precio muy alejado de lo que se ha presupuestado antes.
  const desviadas = partidas.filter((i) => {
    const p = i.linea.patron;
    return p && p.desviacion_pct !== null && Math.abs(p.desviacion_pct) >= 30 && (p.confianza ?? 0) >= 0.5;
  });
  if (desviadas.length) {
    hallazgos.push(hallazgo(
      'desviacion_precio', 'media', 'Precios alejados de lo habitual',
      `${desviadas.length} precios se separan un 30% o más del precio medio aprendido en presupuestos anteriores.`,
      desviadas,
      desviadas.slice(0, 12).map((i) => `${i.linea.codigo || '—'}: ${i.linea.precio_unitario} € frente a ${i.linea.patron.precio_medio} € de media (${i.linea.patron.desviacion_pct}%)`)
    ));
  }

  // 8. Suma de importes frente al total que declara el documento.
  const totalDocumento = opciones.totalDocumento ?? null;
  const importeConocido = partidas.reduce((a, i) => a + (i.linea.importe ?? 0), 0);
  if (totalDocumento !== null && totalDocumento > 0 && Math.abs(importeConocido - totalDocumento) > Math.max(1, totalDocumento * 0.01)) {
    hallazgos.push({
      id: 'total_descuadrado',
      tipo: 'total_descuadrado',
      severidad: 'alta',
      titulo: 'El total no cuadra con las líneas',
      detalle: `La suma de importes leídos (${redondear(importeConocido)} €) no coincide con el total del documento (${redondear(totalDocumento)} €). Falta alguna línea o alguna se ha leído mal.`,
      evidencia: [`Suma de líneas: ${redondear(importeConocido)} €`, `Total del documento: ${redondear(totalDocumento)} €`],
      lineas_indices: [],
      estado_revision: 'pendiente',
      nota_revision: '',
      revisado_por: '',
      revisado_en: null,
    });
  }

  const orden = { alta: 0, media: 1, baja: 2 } as Record<string, number>;
  hallazgos.sort((a, b) => (orden[a.severidad] ?? 3) - (orden[b.severidad] ?? 3));

  const totales = {
    lineas: lineas.length,
    partidas: partidas.length,
    con_precio: partidas.filter((i) => i.linea.precio_unitario !== null).length,
    sin_precio: sinPrecio.length,
    importe_conocido: redondear(importeConocido),
    importe_estimado: redondear(partidas.reduce((a, i) => {
      const { cantidad, precio_unitario: precio, importe } = i.linea;
      if (importe !== null) return a + importe;
      if (cantidad !== null && precio !== null) return a + cantidad * precio;
      return a;
    }, 0)),
    total_documento: totalDocumento,
    hallazgos: hallazgos.length,
    hallazgos_alta: hallazgos.filter((h) => h.severidad === 'alta').length,
  };

  return { hallazgos, totales };
}