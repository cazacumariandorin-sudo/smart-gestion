/**
 * Pruebas de la Fase 4: vincular la factura borrador PREPARADA con la factura OFICIAL del libro de IVA.
 * Ejecutar desde la raíz del proyecto:   node --experimental-strip-types base44/shared/vinculoFactura.test.mjs
 */
import fs from 'fs';
import os from 'os';
import path from 'path';
import { fileURLToPath, pathToFileURL } from 'url';

const AQUI = path.dirname(fileURLToPath(import.meta.url));
const FUNCIONES = path.resolve(AQUI, '../functions');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'vinculo-test-'));
fs.mkdirSync(path.join(tmp, 'shared'));
for (const f of fs.readdirSync(AQUI).filter((x) => x.endsWith('.ts') && !x.endsWith('.test.ts'))) fs.copyFileSync(path.join(AQUI, f), path.join(tmp, 'shared', f));
fs.writeFileSync(path.join(tmp, 'mock-sdk.mjs'), `
const PREF = { Presupuesto: 'PRE', FacturaBorrador: 'FBR' };
function entidad(nombre) {
  const ctx = globalThis.__ctx; const rec = (v) => JSON.parse(JSON.stringify(v));
  const tabla = () => (ctx.db[nombre] ||= []);
  return {
    list: async () => tabla().map(rec).reverse(),
    filter: async (q = {}) => tabla().filter((r) => Object.entries(q).every(([k, v]) => r[k] === v)).map(rec),
    get: async (id) => { const r = tabla().find((x) => x.id === id); if (!r) throw new Error('not found'); return rec(r); },
    create: async (o) => { const r = { id: nombre[0] + (tabla().length + 1), ...rec(o) }; tabla().push(r); return rec(r); },
    update: async (id, patch) => { const r = tabla().find((x) => x.id === id); Object.assign(r, rec(patch)); return rec(r); },
    delete: async (id) => { const i = tabla().findIndex((x) => x.id === id); if (i < 0) throw new Error('not found'); tabla().splice(i, 1); return {}; },
  };
}
export function createClientFromRequest(_req) {
  const ctx = globalThis.__ctx;
  const entities = new Proxy({}, { get: (_t, n) => entidad(n) });
  return { auth: { me: async () => ctx.user }, entities, asServiceRole: { entities },
    functions: { invoke: async (_n, p) => { const t = (ctx.db[p.entidad] ||= []); const n = t.filter((x) => x.codigo_registro).length + 1; const cod = PREF[p.entidad] + '-' + p.anio_override + '-' + String(n).padStart(5, '0'); t.find((x) => x.id === p.record_id).codigo_registro = cod; return { data: { id_generado: cod } }; } } };
}`);
for (const n of ['vincularFacturaOficial', 'cambiarEstadoFacturaBorrador', 'guardarFacturaBorrador', 'cambiarEstadoPresupuesto']) {
  fs.mkdirSync(path.join(tmp, 'functions', n), { recursive: true });
  fs.writeFileSync(path.join(tmp, 'functions', n, 'entry.ts'), fs.readFileSync(path.join(FUNCIONES, n, 'entry.ts'), 'utf8').replace('npm:@base44/sdk@0.8.31', '../../mock-sdk.mjs'));
}
const H = {};
globalThis.Deno = { serve: (h) => { globalThis.__ultimo = h; } };
for (const [k, n] of [['vincular', 'vincularFacturaOficial'], ['estado', 'cambiarEstadoFacturaBorrador'], ['guardar', 'guardarFacturaBorrador'], ['estadoP', 'cambiarEstadoPresupuesto']]) {
  await import(pathToFileURL(path.join(tmp, 'functions', n, 'entry.ts')).href); H[k] = globalThis.__ultimo;
}
const V = await import(pathToFileURL(path.join(tmp, 'shared', 'vinculoFactura.ts')).href);

let ok = 0, fail = 0;
const t = (n, c, x = '') => { c ? ok++ : (fail++, console.log('FALLA', n, x)); };
const llamar = async (fn, user, body) => { globalThis.__ctx.user = user; const rs = await H[fn](new Request('http://x/', { method: 'POST', body: JSON.stringify(body) })); return { s: rs.status, j: await rs.json() }; };
const U = (role) => ({ role, email: role + '@simantec.es' });
const L = (d, c, p, iva = 21, extra = {}) => ({ tipo: 'linea', descripcion: d, cantidad: c, precio_unitario: p, iva_pct: iva, total: Math.round(c * p * 100) / 100, cuota_iva: Math.round(c * p * iva) / 100, ...extra });

// ═══ 1) Módulo puro ═══════════════════════════════════════════════════════════════════════════
const libro0 = [
  { id: 'i1', tipo: 'emitida', numero_factura: '2026-0104', fecha_factura: '2026-10-19', base_imponible: 657.5, cuota_iva: 138.08, total_factura: 795.58, nif_contraparte: 'B87772463', estado: 'revisada' },
  { id: 'i2', tipo: 'emitida', numero_factura: '2026-0105', fecha_factura: '2026-10-20', base_imponible: 100, cuota_iva: 21, total_factura: 121, nif_contraparte: 'B1', estado: 'anulada' },
  { id: 'i3', tipo: 'recibida', numero_factura: '2026-0104', fecha_factura: '2026-10-19', base_imponible: 5, cuota_iva: 1, nif_contraparte: 'X' },
];
t('buscarEnLibro: encuentra la emitida por número ("2026 0104", minúsculas, espacios)', V.buscarEnLibro(' 2026 0104 ', libro0).length === 1 && V.buscarEnLibro('2026-0104', libro0)[0].id === 'i1');
t('buscarEnLibro: ignora las anuladas y las recibidas', V.buscarEnLibro('2026-0105', libro0).length === 0 && V.buscarEnLibro('2026-0104', libro0).every((f) => f.tipo === 'emitida'));
t('buscarEnLibro: número vacío o inexistente → nada', V.buscarEnLibro('', libro0).length === 0 && V.buscarEnLibro(null, libro0).length === 0 && V.buscarEnLibro('2026-9999', libro0).length === 0);
const bor = { numero_oficial: '2026-0104', base_imponible: 657.5, total_con_iva: 795.58 };
let c = V.compararConLibro({ borrador: bor, cliente: { nif: ' b87772463 ' }, libro: libro0 });
t('comparar: coincide (base, total y NIF normalizado)', c.encontrada && c.coincide && !c.ambigua && c.diferencias.length === 0 && c.oficial.base === 657.5 && c.oficial.total === 795.58 && c.oficial.nif === 'B87772463', JSON.stringify(c));
c = V.compararConLibro({ borrador: { ...bor, base_imponible: 700, total_con_iva: 847 }, cliente: { nif: 'B87772463' }, libro: libro0 });
t('comparar: base y total distintos → 2 diferencias que citan ambos importes', !c.coincide && c.diferencias.length === 2 && /657,50/.test(c.diferencias[0]) && /700,00/.test(c.diferencias[0]), JSON.stringify(c.diferencias));
t('comparar: NIF distinto → diferencia de NIF', V.compararConLibro({ borrador: bor, cliente: { nif: 'B00000001' }, libro: libro0 }).diferencias.some((d) => /NIF/.test(d)));
t('comparar: cliente sin NIF no genera diferencia de NIF', V.compararConLibro({ borrador: bor, cliente: {}, libro: libro0 }).coincide === true);
t('comparar: una diferencia de 0,005 € (redondeo) no cuenta', V.compararConLibro({ borrador: { ...bor, base_imponible: 657.505 }, cliente: {}, libro: libro0 }).coincide === true);
t('comparar: no encontrada', V.compararConLibro({ borrador: { ...bor, numero_oficial: '2026-0999' }, libro: libro0 }).encontrada === false);
const dosIva = [{ id: 'a', tipo: 'emitida', numero_factura: '2026-0200', fecha_factura: '2026-11-02', base_imponible: 100, cuota_iva: 21, total_factura: 121, nif_contraparte: 'B1' }, { id: 'b', tipo: 'emitida', numero_factura: '2026-0200', fecha_factura: '2026-11-02', base_imponible: 50, cuota_iva: 5, total_factura: 55, nif_contraparte: 'B1' }];
c = V.compararConLibro({ borrador: { numero_oficial: '2026-0200', base_imponible: 150, total_con_iva: 176 }, cliente: { nif: 'B1' }, libro: dosIva });
t('comparar: una factura con dos tipos de IVA (dos registros) se suma (150 / 26 / 176)', c.coincide && c.oficial.base === 150 && c.oficial.iva === 26 && c.oficial.total === 176 && c.oficial.ids.length === 2, JSON.stringify(c));
c = V.compararConLibro({ borrador: { numero_oficial: '2026-0200', base_imponible: 150, total_con_iva: 176 }, libro: [dosIva[0], { ...dosIva[1], fecha_factura: '2026-12-01' }] });
t('comparar: dos facturas distintas con el mismo número → ambigua, no se vincula sola', c.encontrada && c.ambigua && !c.coincide);
t('presupuestoFacturado: por tramos, solo cuando la suma cubre el importe', V.presupuestoFacturado({ id: 'p', importe: 1000 }, [{ estado: 'emitida', presupuesto_id: 'p', base_imponible: 400 }]).facturado === false && V.presupuestoFacturado({ id: 'p', importe: 1000 }, [{ estado: 'emitida', presupuesto_id: 'p', base_imponible: 400 }, { estado: 'emitida', presupuesto_id: 'p', base_imponible: 600 }]).facturado === true);
t('presupuestoFacturado: las preparadas, anuladas y de otros presupuestos no cuentan; importe 0 nunca se factura', V.presupuestoFacturado({ id: 'p', importe: 100 }, [{ estado: 'preparada', presupuesto_id: 'p', base_imponible: 100 }, { estado: 'anulada', presupuesto_id: 'p', base_imponible: 100 }, { estado: 'emitida', presupuesto_id: 'otro', base_imponible: 100 }]).facturado === false && V.presupuestoFacturado({ id: 'p', importe: 0 }, [{ estado: 'emitida', presupuesto_id: 'p', base_imponible: 0 }]).facturado === false);

// ═══ 2) Función del servidor ═════════════════════════════════════════════════════════════════
const nuevo = () => {
  globalThis.__ctx = { user: null, db: {
    Client: [{ id: 'cl1', name: 'REGENERA', nif: 'B87772463' }],
    FacturaIVA: JSON.parse(JSON.stringify(libro0)),
    Presupuesto: [{ id: 'P1', codigo_registro: 'PRE-2026-00001', estado: 'aceptado', importe: 657.5, cliente_id: 'cl1', historial_estados: [] }],
    FacturaBorrador: [{ id: 'F1', codigo_registro: 'FBR-2026-00001', estado: 'preparada', numero_oficial: '2026-0104', cliente_id: 'cl1', presupuesto_id: 'P1', base_imponible: 657.5, importe: 657.5, total_con_iva: 795.58, partes_trabajo_ids: ['pt1'], conceptos: [L('x', 1, 657.5, 21, { parte_id: 'pt1' })], historial_estados: [] }],
  } };
  return globalThis.__ctx.db;
};
let db = nuevo();
for (const rol of ['técnico', 'ingeniero', 'contabilidad', 'jefe_obra', 'operario', 'usuario_demo']) t(`${rol} no puede vincular (403)`, (await llamar('vincular', U(rol), { id: 'F1' })).s === 403);
t('sin usuario → 401; sin id → 400; id inexistente → 404', (await llamar('vincular', null, { id: 'F1' })).s === 401 && (await llamar('vincular', U('gerencia'), {})).s === 400 && (await llamar('vincular', U('gerencia'), { id: 'nope' })).s === 404);
t('con los roles sin acceso la factura no cambió', db.FacturaBorrador[0].estado === 'preparada');
for (const rol of ['admin', 'propietario', 'gerencia', 'administracion', 'director_comercial']) { db = nuevo(); t(`${rol} puede comprobar`, (await llamar('vincular', U(rol), { id: 'F1', solo_comprobar: true })).s === 200); }

db = nuevo();
let r = await llamar('vincular', U('gerencia'), { id: 'F1', solo_comprobar: true });
t('solo comprobar: devuelve la factura oficial encontrada y que coincide, sin cambiar nada', r.s === 200 && r.j.encontrada && r.j.coincide && r.j.oficial.numero_factura === '2026-0104' && db.FacturaBorrador[0].estado === 'preparada' && db.Presupuesto[0].estado === 'aceptado', JSON.stringify(r.j));
db.FacturaBorrador[0].estado = 'borrador'; r = await llamar('vincular', U('gerencia'), { id: 'F1' });
t('un borrador sin preparar no se vincula → 409 NO_PREPARADA', r.s === 409 && r.j.code === 'NO_PREPARADA'); db.FacturaBorrador[0].estado = 'preparada';
db.FacturaIVA.length = 0; r = await llamar('vincular', U('gerencia'), { id: 'F1' });
t('si la factura oficial aún no está en el libro → 409 con el consejo de importar el export', r.s === 409 && r.j.code === 'FACTURA_OFICIAL_NO_ENCONTRADA' && /Importa/.test(r.j.error) && db.FacturaBorrador[0].estado === 'preparada');

db = nuevo(); r = await llamar('vincular', U('director_comercial'), { id: 'F1' });
const f1 = db.FacturaBorrador[0], p1 = db.Presupuesto[0];
t('vincular (director comercial, aunque no pueda leer el libro): la factura pasa a "emitida"', r.s === 200 && f1.estado === 'emitida' && f1.factura_iva_id === 'i1' && f1.vinculado_por === 'director_comercial@simantec.es' && !!f1.emitida_fecha && f1.vinculo_diferencias.length === 0, JSON.stringify(r.j));
t('historial: queda quién vinculó y con qué factura oficial', f1.historial_estados.at(-1).estado === 'emitida' && /2026-0104/.test(f1.historial_estados.at(-1).motivo));
t('el presupuesto de origen pasa a "facturado" (657,50 cubre 657,50) con su historial', p1.estado === 'facturado' && p1.historial_estados.at(-1).estado === 'facturado' && r.j.presupuesto.estado === 'facturado' && r.j.presupuesto.facturado === 657.5);
t('ya vinculada → 409 YA_EMITIDA', (await llamar('vincular', U('gerencia'), { id: 'F1' })).j.code === 'YA_EMITIDA');
t('una emitida ya no se anula ni se devuelve a borrador a mano (la factura oficial existe)', (await llamar('estado', U('gerencia'), { id: 'F1', estado: 'anulada' })).s === 409 && (await llamar('estado', U('gerencia'), { id: 'F1', estado: 'borrador' })).s === 409);
t('una emitida sigue ocupando sus partes: otra factura con el mismo parte → 409', (await llamar('guardar', U('gerencia'), { cliente_id: 'cl1', fecha: '2026-11-03', partes_trabajo_ids: ['pt1'], conceptos: [{ descripcion: 'otra', cantidad: 1, precio_unitario: 10 }] })).j.code === 'PARTE_YA_EN_DOCUMENTO');

// Diferencias
db = nuevo(); db.FacturaIVA[0].base_imponible = 700; db.FacturaIVA[0].total_factura = 847; db.FacturaIVA[0].cuota_iva = 147;
r = await llamar('vincular', U('gerencia'), { id: 'F1' });
t('con diferencias: 409 DIFERENCIAS con el detalle y NO se vincula', r.s === 409 && r.j.code === 'DIFERENCIAS' && r.j.diferencias.length === 2 && db.FacturaBorrador[0].estado === 'preparada' && db.Presupuesto[0].estado === 'aceptado');
r = await llamar('vincular', U('gerencia'), { id: 'F1', confirmar_diferencias: true });
t('confirmando las diferencias se vincula y se dejan guardadas', r.s === 200 && db.FacturaBorrador[0].estado === 'emitida' && db.FacturaBorrador[0].vinculo_diferencias.length === 2 && /diferencias confirmadas/.test(db.FacturaBorrador[0].historial_estados.at(-1).motivo));
t('con diferencias, el presupuesto se factura por lo que cubre el BORRADOR (657,50), no por lo que dice la oficial', db.Presupuesto[0].estado === 'facturado');
db = nuevo(); db.FacturaIVA.push({ ...db.FacturaIVA[0], id: 'i9', fecha_factura: '2026-11-30' });
r = await llamar('vincular', U('gerencia'), { id: 'F1' });
t('dos facturas distintas con ese número en el libro → 409 AMBIGUA, ni siquiera confirmando', r.s === 409 && r.j.code === 'FACTURA_OFICIAL_AMBIGUA' && (await llamar('vincular', U('gerencia'), { id: 'F1', confirmar_diferencias: true })).j.code === 'FACTURA_OFICIAL_AMBIGUA');
db = nuevo(); db.FacturaBorrador.push({ id: 'F2', codigo_registro: 'FBR-2026-00002', estado: 'emitida', factura_iva_id: 'i1', numero_oficial: 'otro', cliente_id: 'cl1' });
t('el mismo registro del libro no se vincula a dos facturas → 409 YA_VINCULADA', (await llamar('vincular', U('gerencia'), { id: 'F1' })).j.code === 'YA_VINCULADA');

// Facturación por tramos
db = nuevo(); db.Presupuesto[0].importe = 1000; db.FacturaBorrador[0].base_imponible = 657.5;
db.FacturaBorrador.push({ id: 'F2', codigo_registro: 'FBR-2026-00002', estado: 'preparada', numero_oficial: '2026-0200', cliente_id: 'cl1', presupuesto_id: 'P1', base_imponible: 342.5, importe: 342.5, total_con_iva: 414.43, conceptos: [], historial_estados: [] });
db.FacturaIVA.push({ id: 'i10', tipo: 'emitida', numero_factura: '2026-0200', fecha_factura: '2026-11-10', base_imponible: 342.5, cuota_iva: 71.93, total_factura: 414.43, nif_contraparte: 'B87772463', estado: 'revisada' });
r = await llamar('vincular', U('gerencia'), { id: 'F1' });
t('por tramos: el primer tramo (657,50 de 1.000) deja el presupuesto en "aceptado" y dice cuánto va facturado', r.s === 200 && db.Presupuesto[0].estado === 'aceptado' && r.j.presupuesto.facturado === 657.5 && r.j.presupuesto.importe === 1000 && r.j.presupuesto.estado === 'aceptado', JSON.stringify(r.j.presupuesto));
r = await llamar('vincular', U('gerencia'), { id: 'F2' });
t('por tramos: el segundo tramo completa los 1.000 y el presupuesto pasa a "facturado"', r.s === 200 && db.Presupuesto[0].estado === 'facturado' && r.j.presupuesto.facturado === 1000, JSON.stringify(r.j.presupuesto));

// Deshacer
for (const rol of ['director_comercial', 'técnico', 'ingeniero']) t(`${rol} no puede deshacer un vínculo (403)`, (await llamar('vincular', U(rol), { id: 'F1', desvincular: true })).s === 403);
r = await llamar('vincular', U('gerencia'), { id: 'F2', desvincular: true });
t('deshacer el segundo tramo: la factura vuelve a "preparada", sin vínculo, y el presupuesto vuelve a "aceptado" (faltan 342,50)', r.s === 200 && db.FacturaBorrador[1].estado === 'preparada' && !db.FacturaBorrador[1].factura_iva_id && !db.FacturaBorrador[1].vinculado_por && db.Presupuesto[0].estado === 'aceptado' && r.j.presupuesto.estado === 'aceptado' && r.j.presupuesto.facturado === 657.5, JSON.stringify(r.j.presupuesto));
t('deshacer deja constancia en el historial del presupuesto y de la factura', /Deshecho/.test(db.Presupuesto[0].historial_estados.at(-1).motivo) && /deshecho/.test(db.FacturaBorrador[1].historial_estados.at(-1).motivo));
t('deshacer una factura que no está vinculada → 409 NO_EMITIDA', (await llamar('vincular', U('gerencia'), { id: 'F2', desvincular: true })).j.code === 'NO_EMITIDA');
t('tras deshacer se puede volver a vincular', (await llamar('vincular', U('gerencia'), { id: 'F2' })).s === 200 && db.Presupuesto[0].estado === 'facturado');
t('un presupuesto facturado no se puede cambiar a mano (ni rechazar ni reabrir)', (await llamar('estadoP', U('gerencia'), { id: 'P1', estado: 'rechazado' })).s === 409 && (await llamar('estadoP', U('gerencia'), { id: 'P1', estado: 'borrador' })).s === 409);

fs.rmSync(tmp, { recursive: true, force: true });
console.log(`vínculo con la factura oficial: ${ok} OK, ${fail} fallos`); process.exit(fail ? 1 : 0);
