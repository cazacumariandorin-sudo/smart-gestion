// Etiquetas y formateo compartidos por las pantallas de aprendizaje de presupuestos.

export const eur = (n) => (n === null || n === undefined || n === ''
  ? '—'
  : Number(n).toLocaleString('es-ES', { style: 'currency', currency: 'EUR' }));

export const num = (n) => (n === null || n === undefined || n === ''
  ? '—'
  : Number(n).toLocaleString('es-ES', { maximumFractionDigits: 2 }));

export const SEVERIDAD = {
  alta: 'bg-red-100 text-red-700',
  media: 'bg-amber-100 text-amber-800',
  baja: 'bg-slate-100 text-slate-700',
};

export const ESTADO_PATRON = {
  pendiente: 'bg-amber-100 text-amber-800',
  confirmado: 'bg-green-100 text-green-700',
  descartado: 'bg-slate-100 text-slate-600',
};

export const ESTADO_HALLAZGO = {
  pendiente: 'bg-slate-100 text-slate-700',
  confirmado: 'bg-green-100 text-green-700',
  corregido: 'bg-amber-100 text-amber-800',
  descartado: 'bg-slate-100 text-slate-500',
};

// Misma normalización que base44/shared/aprendizajePresupuesto.ts: si cambia
// aquí tiene que cambiar allí, o los patrones dejan de coincidir.
const UNIDADES = {
  m2: 'm2', 'm²': 'm2', m3: 'm3', 'm³': 'm3', ml: 'ml', m: 'm', ud: 'ud', uds: 'ud', u: 'ud',
  kg: 'kg', h: 'h', pa: 'pa', dia: 'día', 'día': 'día', mes: 'mes', global: 'pa', jgo: 'jgo',
};

export const normalizarTexto = (valor) => String(valor ?? '')
  .toUpperCase()
  .normalize('NFD')
  .replace(/[\u0300-\u036f]/g, '')
  .replace(/[^A-Z0-9]+/g, ' ')
  .replace(/\s+/g, ' ')
  .trim();

export const normalizarUnidad = (unidad) => {
  const s = String(unidad ?? '').toLowerCase().replace(/[.\s]/g, '');
  return UNIDADES[s] || s || 'ud';
};

export const clavePatron = (descripcion, unidad) => {
  const base = normalizarTexto(descripcion).slice(0, 100);
  return base ? `${base}|${normalizarUnidad(unidad)}` : '';
};