/**
 * Prueba de PANTALLA del panel "Tareas pendientes" del Panel General.
 * Comprueba que al completar o descartar una tarea desaparece del panel (antes seguía a la vista porque el panel
 * usa una copia de la lista), que el panel se cierra al resolver la última y que un error del servidor se avisa.
 * Ejecutar desde la raíz del proyecto:   node base44/shared/ui-tareasIndicador.test.mjs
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
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'ui-tareas-'));
fs.writeFileSync(path.join(tmp, 'stub-client.js'), `
const ent = new Proxy({}, { get: (_t, nombre) => ({
  list: async () => [], filter: async () => [],
  update: async (id, datos) => { globalThis.__updates.push([nombre, id, datos]); if (globalThis.__fallar) throw Object.assign(new Error('403'), { response: { data: { error: 'Forbidden' } } }); return { id, ...datos }; } }) });
export const base44 = { entities: ent, functions: { invoke: async () => ({ data: {} }) }, auth: { me: async () => ({ role: 'propietario', email: 'p@x.es' }) } };
export default base44;`);
fs.writeFileSync(path.join(tmp, 'stub-sonner.js'), `export const toast = { error: (m) => globalThis.__toasts.push(['error', m]), success: (m) => globalThis.__toasts.push(['success', m]), info() {}, warning() {} }; export const Toaster = () => null;`);
fs.writeFileSync(path.join(tmp, 'entry.jsx'), `
import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { MemoryRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { PanelTareas } from '@/components/dashboard/TareasIndicador';
export { React, act, createRoot, MemoryRouter, QueryClient, QueryClientProvider, PanelTareas };`);
const esbuild = await import(pathToFileURL(path.join(ROOT, 'node_modules/esbuild/lib/main.js')).href);
const resolverSrc = (p) => { const b = path.resolve(ROOT, 'src', p); for (const c of [b, b + '.jsx', b + '.js', path.join(b, 'index.jsx'), path.join(b, 'index.js')]) if (fs.existsSync(c) && fs.statSync(c).isFile()) return c; return null; };
await esbuild.build({
  entryPoints: [path.join(tmp, 'entry.jsx')], bundle: true, platform: 'node', format: 'esm', outfile: path.join(tmp, 'out.mjs'), jsx: 'automatic', logLevel: 'silent',
  plugins: [{ name: 'alias', setup(b) {
    b.onResolve({ filter: /^@\/api\/base44Client$/ }, () => ({ path: path.join(tmp, 'stub-client.js') }));
    b.onResolve({ filter: /^sonner$/ }, () => ({ path: path.join(tmp, 'stub-sonner.js') }));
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
for (const k of ['HTMLElement', 'HTMLInputElement', 'Node', 'Event', 'MouseEvent', 'KeyboardEvent', 'MutationObserver', 'getComputedStyle', 'DocumentFragment', 'Element', 'SVGElement']) globalThis[k] = w[k];
globalThis.requestAnimationFrame = (f) => setTimeout(f, 0); globalThis.cancelAnimationFrame = clearTimeout; globalThis.IS_REACT_ACT_ENVIRONMENT = true;
globalThis.ResizeObserver = class { observe() {} unobserve() {} disconnect() {} }; w.ResizeObserver = globalThis.ResizeObserver;
w.matchMedia = w.matchMedia || (() => ({ matches: false, addListener() {}, removeListener() {}, addEventListener() {}, removeEventListener() {} }));
w.HTMLElement.prototype.scrollIntoView = () => {};
const { React, act, createRoot, MemoryRouter, QueryClient, QueryClientProvider, PanelTareas } = await import(pathToFileURL(path.join(tmp, 'out.mjs')).href);

let ok = 0, fail = 0; const t = (n, c, x = '') => { c ? ok++ : (fail++, console.log('FALLA', n, x)); };
const dormir = (ms) => new Promise((r) => setTimeout(r, ms));
const flush = () => act(async () => { await dormir(90); });
const norm = (s) => String(s).replace(/\u00a0/g, ' ').replace(/\s+/g, ' ');
const texto = () => norm(document.body.textContent);
const botonesCon = (txt) => [...document.querySelectorAll('button')].filter((b) => norm(b.textContent).includes(txt));
const click = async (el) => { await act(async () => { fireEvent.click(el); }); await flush(); };
const tarea = (id, titulo, extra = {}) => ({ id, titulo, descripcion: 'Descripción de ' + titulo, estado: 'pendiente', prioridad: 'alta', tipo: 'revision', fecha_limite: '2026-12-18', ...extra });
async function abrir(tareas) {
  globalThis.__updates = []; globalThis.__toasts = []; globalThis.__fallar = false; let cerrado = 0;
  document.body.innerHTML = '<div id="root"></div>';
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const root = createRoot(document.getElementById('root'));
  await act(async () => { root.render(React.createElement(MemoryRouter, null, React.createElement(QueryClientProvider, { client: qc }, React.createElement(PanelTareas, { tareasSeleccionadas: tareas, onClose: () => { cerrado++; } })))); });
  await flush();
  return { root, cerrado: () => cerrado };
}

let p = await abrir([tarea('t1', 'Duplicados económicos: 29 grupos'), tarea('t2', 'Revisar nóminas'), tarea('t3', 'Tarea ya resuelta', { estado: 'completada' })]);
t('el panel muestra solo las pendientes (2 de 3)', texto().includes('Duplicados económicos') && texto().includes('Revisar nóminas') && !texto().includes('Tarea ya resuelta'));
await click(botonesCon('Completar')[0]);
t('completar: se guarda en el servidor (estado "completada" de t1)', globalThis.__updates.length === 1 && globalThis.__updates[0][1] === 't1' && globalThis.__updates[0][2].estado === 'completada', JSON.stringify(globalThis.__updates));
t('completar: la tarea DESAPARECE del panel al instante (antes seguía a la vista)', !texto().includes('Duplicados económicos') && texto().includes('Revisar nóminas'));
t('completar: el panel sigue abierto mientras quede otra pendiente', p.cerrado() === 0);
await click(botonesCon('Descartar')[0]);
t('descartar: se guarda como "descartada" para t2', globalThis.__updates.at(-1)[1] === 't2' && globalThis.__updates.at(-1)[2].estado === 'descartada');
t('al resolver la última tarea, el panel se cierra solo', p.cerrado() >= 1);
await act(async () => p.root.unmount());

p = await abrir([tarea('t1', 'Duplicados económicos: 29 grupos')]);
globalThis.__fallar = true;
await click(botonesCon('Completar')[0]);
t('si el servidor rechaza el cambio, se avisa con el motivo', globalThis.__toasts.some(([k, m]) => k === 'error' && /No se pudo actualizar la tarea/.test(m) && /Forbidden/.test(m)), JSON.stringify(globalThis.__toasts));
t('si falla, la tarea sigue ahí, el panel no se cierra y se puede reintentar', texto().includes('Duplicados económicos') && p.cerrado() === 0 && botonesCon('Completar')[0] && !botonesCon('Completar')[0].disabled);
globalThis.__fallar = false;
await click(botonesCon('Completar')[0]);
t('al reintentar con éxito, la tarea desaparece y el panel se cierra', !texto().includes('Duplicados económicos') && p.cerrado() >= 1);
await act(async () => p.root.unmount());
fs.rmSync(tmp, { recursive: true, force: true });
console.log(`panel de tareas pendientes: ${ok} OK, ${fail} fallos`); process.exit(fail ? 1 : 0);
