/**
 * Prueba de PANTALLA de las facturas borrador (Fase 4: vincular con la factura oficial).
 * Abre la pantalla de verdad en jsdom (sin tocar el proyecto: jsdom se instala en /tmp) y pulsa lo que pulsaría una persona.
 * Ejecutar desde la raíz del proyecto:   node base44/shared/ui-facturasBorrador.test.mjs
 */
import fs from 'fs';
import os from 'os';
import path from 'path';
import { execSync } from 'child_process';
import { createRequire } from 'module';
import { fileURLToPath, pathToFileURL } from 'url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const JSD = path.join(os.tmpdir(), 'jsd-pruebas');
if (!fs.existsSync(path.join(JSD, 'node_modules/jsdom'))) {
  fs.mkdirSync(JSD, { recursive: true });
  fs.writeFileSync(path.join(JSD, 'package.json'), '{"name":"jsd","private":true}');
  execSync('npm i jsdom@24 @testing-library/dom@10 --no-audit --no-fund --silent', { cwd: JSD, stdio: 'ignore', timeout: 120000 });
}
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'ui-fb-'));
fs.writeFileSync(path.join(tmp, 'stub-client.js'), `
const d = () => globalThis.__datos;
const ent = new Proxy({}, { get: (_t, nombre) => ({
  list: async () => (d()[nombre] || []), filter: async () => (d()[nombre + '_filter'] || d()[nombre] || []),
  get: async (id) => { const x = (d()[nombre] || []).find((r) => r.id === id); if (!x) throw new Error('no existe'); return x; },
  create: async (x) => ({ id: 'n', ...x }), update: async (id, x) => ({ id, ...x }) }) });
export const base44 = { entities: ent, functions: { invoke: async (nombre, datos) => { d().llamadas.push([nombre, datos]); return globalThis.__invoke(nombre, datos); } },
  auth: { me: async () => ({ role: d().rol || 'gerencia', email: 'g@x.es' }) }, integrations: { Core: {} } };
export default base44;`);
fs.writeFileSync(path.join(tmp, 'stub-auth.jsx'), `
export class AuthLoadTimeoutError extends Error {}
export const AuthProvider = ({ children }) => children;
export const useAuth = () => ({ user: { role: globalThis.__datos?.rol || 'gerencia', email: 'g@x.es', full_name: 'Prueba' }, isAuthenticated: true, isLoadingAuth: false, isLoadingPublicSettings: false, authError: null, appPublicSettings: {}, logout() {}, navigateToLogin() {}, checkAppState() {} });`);
fs.writeFileSync(path.join(tmp, 'entry.jsx'), `
import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { MemoryRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import FacturasBorrador from '@/pages/FacturasBorrador';
import Presupuestos from '@/pages/Presupuestos';
export { React, act, createRoot, MemoryRouter, QueryClient, QueryClientProvider, FacturasBorrador, Presupuestos };`);
const esbuild = await import(pathToFileURL(path.join(ROOT, 'node_modules/esbuild/lib/main.js')).href);
const resolverSrc = (p) => { const b = path.resolve(ROOT, 'src', p); for (const c of [b, b + '.jsx', b + '.js', path.join(b, 'index.jsx'), path.join(b, 'index.js')]) if (fs.existsSync(c) && fs.statSync(c).isFile()) return c; return null; };
await esbuild.build({
  entryPoints: [path.join(tmp, 'entry.jsx')], bundle: true, platform: 'node', format: 'esm', outfile: path.join(tmp, 'out.mjs'), jsx: 'automatic', logLevel: 'silent',
  plugins: [{ name: 'alias', setup(b) {
    b.onResolve({ filter: /^@\/api\/base44Client$/ }, () => ({ path: path.join(tmp, 'stub-client.js') }));
    b.onResolve({ filter: /^@\/lib\/AuthContext(\.jsx)?$/ }, () => ({ path: path.join(tmp, 'stub-auth.jsx') }));
    b.onResolve({ filter: /^@\// }, (a) => { const r = resolverSrc(a.path.slice(2)); return r ? { path: r } : { errors: [{ text: 'no se encuentra ' + a.path }] }; });
  } }],
  loader: { '.js': 'jsx', '.jsx': 'jsx', '.png': 'dataurl', '.svg': 'dataurl', '.css': 'empty' },
  define: { 'import.meta.env': '{"MODE":"test","DEV":false,"PROD":true}' }, nodePaths: [path.join(ROOT, 'node_modules')],
  banner: { js: "import { createRequire } from 'module'; const require = createRequire(import.meta.url);" },
});

const { JSDOM } = await import(pathToFileURL(path.join(JSD, 'node_modules/jsdom/lib/api.js')).href);
const { fireEvent } = createRequire(JSD + '/')('@testing-library/dom');
const dom = new JSDOM('<!doctype html><html><body><div id="root"></div></body></html>', { url: 'http://localhost/', pretendToBeVisual: true });
const w = dom.window;
globalThis.window = w; globalThis.document = w.document; Object.defineProperty(globalThis, 'navigator', { value: w.navigator, configurable: true });
for (const k of ['HTMLElement', 'HTMLInputElement', 'HTMLTextAreaElement', 'HTMLSelectElement', 'HTMLAnchorElement', 'Node', 'Event', 'MouseEvent', 'KeyboardEvent', 'MutationObserver', 'getComputedStyle', 'DocumentFragment', 'Element', 'SVGElement']) globalThis[k] = w[k];
globalThis.requestAnimationFrame = (f) => setTimeout(f, 0); globalThis.cancelAnimationFrame = clearTimeout; globalThis.IS_REACT_ACT_ENVIRONMENT = true;
globalThis.ResizeObserver = class { observe() {} unobserve() {} disconnect() {} }; w.ResizeObserver = globalThis.ResizeObserver;
w.matchMedia = w.matchMedia || (() => ({ matches: false, addListener() {}, removeListener() {}, addEventListener() {}, removeEventListener() {} }));
w.HTMLElement.prototype.scrollIntoView = () => {};
let confirmar = true; w.confirm = () => confirmar; globalThis.confirm = w.confirm;
const { React, act, createRoot, MemoryRouter, QueryClient, QueryClientProvider, FacturasBorrador, Presupuestos } = await import(pathToFileURL(path.join(tmp, 'out.mjs')).href);

let ok = 0, fail = 0; const t = (n, c, x = '') => { c ? ok++ : (fail++, console.log('FALLA', n, x)); };
const dormir = (ms) => new Promise((r) => setTimeout(r, ms));
const flush = () => act(async () => { await dormir(90); });
const norm = (s) => String(s).replace(/\u00a0/g, ' ').replace(/\s+/g, ' ');
const texto = () => norm(document.body.textContent);
const botones = () => [...document.querySelectorAll('button')];
const botonesCon = (txt) => botones().filter((b) => norm(b.textContent).includes(txt));
const botonExacto = (txt) => botones().filter((b) => norm(b.textContent).trim() === txt);
const click = async (el) => { await act(async () => { fireEvent.click(el); }); await flush(); };
const conceptos = [{ tipo: 'linea', descripcion: 'x', cantidad: 1, precio_unitario: 657.5, iva_pct: 21, total: 657.5, cuota_iva: 138.08 }];
const fac = (id, n, estado, extra = {}) => ({ id, codigo_registro: 'FBR-2026-0000' + n, titulo: 'Camino Viejo ' + n, cliente_id: 'cl1', cliente_name: 'REGENERA', fecha: '2026-10-19', valido_hasta: '2026-11-18', importe: 657.5, base_imponible: 657.5, iva_total: 138.08, total_con_iva: 795.58, estado, tipo_ingreso: '705', conceptos, historial_estados: [], ...extra });
const datosBase = (rol = 'gerencia') => ({ llamadas: [], rol,
  FacturaBorrador: [fac('f1', 1, 'preparada', { numero_oficial: '2026-0104' }), fac('f2', 2, 'preparada', { numero_oficial: '2026-0300' }), fac('f3', 3, 'emitida', { numero_oficial: '2026-0090', vinculo_diferencias: ['Base imponible: borrador 650,00 € / factura oficial 657,50 €'] }), fac('f4', 4, 'borrador')],
  FacturaIVA_filter: [{ numero_factura: '2026-0104', estado: 'revisada' }, { numero_factura: '2026-0090', estado: 'revisada' }, { numero_factura: '2026-0055', estado: 'anulada' }] });
async function abrir(rol, Pagina = FacturasBorrador, extra = {}) {
  globalThis.__datos = { ...datosBase(rol), ...extra }; document.body.innerHTML = '<div id="root"></div>';
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const root = createRoot(document.getElementById('root'));
  await act(async () => { root.render(React.createElement(MemoryRouter, null, React.createElement(QueryClientProvider, { client: qc }, React.createElement(Pagina)))); });
  await flush(); await flush(); return root;
}
const OFICIAL = { numero_factura: '2026-0104', fecha_factura: '2026-10-19', base: 657.5, iva: 138.08, total: 795.58, nif: 'B87772463', ids: ['i1'] };
const llamadasA = () => globalThis.__datos.llamadas.filter((c) => c[0] === 'vincularFacturaOficial');

let root = await abrir('gerencia');
t('tarjetas: "Vincular con la factura oficial" solo en las 2 preparadas', botonesCon('Vincular con la factura oficial').length === 2);
t('aviso "ya está en el libro de IVA" solo en la preparada cuyo número está en el libro (una)', (texto().match(/ya está en el libro de IVA/g) || []).length === 1 && texto().includes('La factura 2026-0104 ya está en el libro'));
t('emitida: se ve el vínculo y las diferencias confirmadas', texto().includes('Vinculada con la factura oficial 2026-0090') && texto().includes('Con diferencias confirmadas'));
t('gerencia ve "Deshacer vínculo" (1)', botonesCon('Deshacer vínculo').length === 1);
await act(async () => root.unmount());
root = await abrir('director_comercial');
t('director comercial NO ve "Deshacer vínculo", pero sí "Vincular"', botonesCon('Deshacer vínculo').length === 0 && botonesCon('Vincular con la factura oficial').length === 2);
await act(async () => root.unmount());

root = await abrir('gerencia');
globalThis.__invoke = async () => ({ data: { success: true, encontrada: false, ambigua: false, coincide: false, diferencias: [], oficial: null } });
await click(botonesCon('Vincular con la factura oficial')[1]);
t('no encontrada: avisa de que hay que importar el export de Contasimple', texto().includes('todavía no aparece en el libro de IVA') && texto().includes('2026-0300'));
t('no encontrada: el botón es "Vincular" (no "de todos modos") y está desactivado', botonExacto('Vincular')[0]?.disabled === true && botonesCon('de todos modos').length === 0);
let n0 = llamadasA().length; await click(botonesCon('Volver a comprobar')[0]);
t('"Volver a comprobar" vuelve a consultar al servidor (solo comprobar)', llamadasA().length === n0 + 1 && llamadasA().at(-1)[1].solo_comprobar === true && llamadasA().at(-1)[1].id === 'f2');
await click(botonesCon('Cerrar')[0]);
globalThis.__invoke = async (nombre, datos) => datos.solo_comprobar ? ({ data: { success: true, encontrada: true, ambigua: false, coincide: true, diferencias: [], oficial: OFICIAL } }) : ({ data: { success: true, mensaje: 'Vinculada', presupuesto: { codigo_registro: 'PRE-2026-00007', estado: 'facturado', facturado: 657.5, importe: 657.5 } } });
await click(botonesCon('Vincular con la factura oficial')[0]);
t('coincide: muestra la comparación con ✓ y "Coincide con el borrador"', texto().includes('Coincide con el borrador') && texto().includes('657,50') && texto().includes('795,58') && !texto().includes('✗'));
const vb = botonExacto('Vincular')[0];
t('coincide: el botón Vincular está activo', vb && vb.disabled === false);
await click(vb);
const ult = llamadasA().at(-1);
t('vincular: se envía el id y SIN confirmar diferencias', ult[1].id === 'f1' && ult[1].confirmar_diferencias === false && !ult[1].solo_comprobar, JSON.stringify(ult));
t('vincular: el diálogo se cierra', !texto().includes('Vincular con la factura oficial ·'));
globalThis.__invoke = async (nombre, datos) => datos.solo_comprobar ? ({ data: { success: true, encontrada: true, ambigua: false, coincide: false, diferencias: ['Base imponible: borrador 657,50 € / factura oficial 700,00 €', 'Total: borrador 795,58 € / factura oficial 847,00 €'], oficial: { ...OFICIAL, base: 700, total: 847 } } }) : ({ data: { success: true, mensaje: 'Vinculada', presupuesto: null } });
await click(botonesCon('Vincular con la factura oficial')[0]);
t('diferencias: se listan y aparece ✗', texto().includes('Hay diferencias') && texto().includes('700,00') && texto().includes('✗'));
t('diferencias: "Vincular de todos modos" desactivado hasta confirmar', botonExacto('Vincular de todos modos')[0]?.disabled === true);
await click(document.querySelector('input[type=checkbox]'));
t('diferencias: al confirmar se activa', botonExacto('Vincular de todos modos')[0]?.disabled === false);
await click(botonExacto('Vincular de todos modos')[0]);
t('diferencias confirmadas: se envía confirmar_diferencias=true', llamadasA().at(-1)[1].confirmar_diferencias === true && llamadasA().at(-1)[1].id === 'f1');
globalThis.__invoke = async () => ({ data: { success: true, encontrada: true, ambigua: true, coincide: false, diferencias: [], oficial: OFICIAL } });
await click(botonesCon('Vincular con la factura oficial')[0]);
t('ambigua: se avisa y el botón (sin "de todos modos") está desactivado', texto().includes('varias facturas distintas') && botonExacto('Vincular')[0]?.disabled === true && botonesCon('de todos modos').length === 0);
await click(botonesCon('Cerrar')[0]);
globalThis.__invoke = async () => { throw Object.assign(new Error('403'), { response: { data: { error: 'Forbidden: no tienes permisos' } } }); };
await click(botonesCon('Vincular con la factura oficial')[0]);
t('error del servidor: se muestra el motivo y no se puede vincular', texto().includes('Forbidden: no tienes permisos') && botonExacto('Vincular')[0]?.disabled === true);
await click(botonesCon('Cerrar')[0]);
globalThis.__invoke = async () => ({ data: { success: true, mensaje: 'Vínculo deshecho' } });
confirmar = false; n0 = llamadasA().length; await click(botonesCon('Deshacer vínculo')[0]);
t('deshacer sin confirmar: no se llama al servidor', llamadasA().length === n0);
confirmar = true; await click(botonesCon('Deshacer vínculo')[0]);
t('deshacer confirmado: se envía desvincular para la emitida (f3)', llamadasA().at(-1)[1].desvincular === true && llamadasA().at(-1)[1].id === 'f3');
await act(async () => root.unmount());
// ═══ Presupuestos: aceptar directamente desde borrador y crear la factura borrador ═══
const pres = (id, n, estado, importe) => ({ id, codigo_registro: 'PRE-2026-0000' + n, titulo: 'Presupuesto ' + n, estado, cliente_name: 'REGENERA', fecha: '2026-10-10', importe, conceptos: [], partes_trabajo_ids: [] });
root = await abrir('gerencia', Presupuestos, { Presupuesto: [pres('p1', 7, 'aceptado', 100), pres('p2', 8, 'borrador', 50), pres('p3', 9, 'enviado', 70)] });
t('presupuestos: "Aceptado" sale en el borrador y en el enviado (2) y "Marcar como enviado" solo en el borrador (1)', botonesCon('Aceptado').length === 2 && botonesCon('Marcar como enviado').length === 1, JSON.stringify([botonesCon('Aceptado').length, botonesCon('Marcar como enviado').length]));
t('presupuestos: "Crear factura borrador" solo en el aceptado (1)', botonesCon('Crear factura borrador').length === 1);
globalThis.__invoke = async () => ({ data: { success: true, mensaje: 'Estado: aceptado' } });
await click(botonesCon('Aceptado')[0]);
const aceptar = globalThis.__datos.llamadas.filter((c) => c[0] === 'cambiarEstadoPresupuesto').at(-1);
t('presupuestos: aceptar el borrador envía su id y "aceptado" al servidor', !!aceptar && aceptar[1].id === 'p2' && aceptar[1].estado === 'aceptado', JSON.stringify(aceptar));
await act(async () => root.unmount());
fs.rmSync(tmp, { recursive: true, force: true });
console.log(`pantalla del vínculo con la factura oficial: ${ok} OK, ${fail} fallos`); process.exit(fail ? 1 : 0);
