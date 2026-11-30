/**
 * vinculoFactura — Fase 4: vincular una factura borrador PREPARADA con la factura OFICIAL que vuelve de Contasimple
 * (el libro de IVA, FacturaIVA). Funciones puras, probadas aparte.
 *  - El vínculo se hace por el número oficial que una persona confirmó al preparar el Excel (DOC-02).
 *  - Se comprueba que base, total y NIF del cliente coinciden; si hay diferencias, una persona debe confirmarlas.
 *  - Un presupuesto pasa a "facturado" cuando lo facturado (facturas emitidas vinculadas) cubre su importe.
 */
import { normalizarNumero } from './presupuestoReglas.ts';

export const TOLERANCIA = 0.01;
/** Roles que pueden deshacer un vínculo (más restringido que vincular). */
export const ROLES_DESVINCULAR = ['admin', 'propietario', 'gerencia', 'administracion'];

const r2 = (n: any) => Math.round((Number(n) || 0) * 100) / 100;
const nifN = (s: any) => String(s ?? '').toUpperCase().replace(/[^A-Z0-9]/g, '');
const eur = (n: number) => `${n.toFixed(2).replace('.', ',')} €`;

/** Registros del libro de IVA que corresponden a ese número: emitidas no anuladas, ignorando mayúsculas, espacios y signos. */
export function buscarEnLibro(numero: any, libro: any[]): any[] {
  const n = normalizarNumero(numero);
  if (!n) return [];
  return (libro || []).filter((f) => f && (f.tipo || 'emitida') === 'emitida' && f.estado !== 'anulada' && normalizarNumero(f.numero_factura) === n);
}

export type Oficial = { numero_factura: string; fecha_factura: string; base: number; iva: number; total: number; nif: string; ids: string[] };

/** Una factura puede tener varios registros (uno por tipo de IVA): se suman. */
export function resumenOficial(registros: any[]): Oficial {
  const base = registros.reduce((s, f) => s + r2(f.base_imponible), 0);
  const iva = registros.reduce((s, f) => s + r2(f.cuota_iva), 0);
  const total = registros.reduce((s, f) => s + (f.total_factura !== undefined && f.total_factura !== null ? r2(f.total_factura) : r2(f.base_imponible) + r2(f.cuota_iva)), 0);
  return {
    numero_factura: registros[0].numero_factura, fecha_factura: registros[0].fecha_factura,
    base: r2(base), iva: r2(iva), total: r2(total), nif: nifN(registros[0].nif_contraparte), ids: registros.map((f) => f.id),
  };
}

export type Comparacion = { encontrada: boolean; ambigua: boolean; coincide: boolean; diferencias: string[]; oficial: Oficial | null };

export function compararConLibro({ borrador, cliente, libro }: { borrador: any; cliente?: any; libro: any[] }): Comparacion {
  const registros = buscarEnLibro(borrador?.numero_oficial, libro);
  if (registros.length === 0) return { encontrada: false, ambigua: false, coincide: false, diferencias: [], oficial: null };
  // Dos facturas distintas con el mismo número (fecha o NIF distintos) es un problema de datos: no se vincula sola.
  const distintas = new Set(registros.map((f) => `${f.fecha_factura}|${nifN(f.nif_contraparte)}`));
  const oficial = resumenOficial(registros);
  if (distintas.size > 1) return { encontrada: true, ambigua: true, coincide: false, diferencias: [], oficial };

  const diferencias: string[] = [];
  const baseBorrador = r2(borrador.base_imponible ?? borrador.importe);
  const totalBorrador = r2(borrador.total_con_iva);
  if (Math.abs(baseBorrador - oficial.base) > TOLERANCIA) diferencias.push(`Base imponible: borrador ${eur(baseBorrador)} / factura oficial ${eur(oficial.base)}`);
  if (Math.abs(totalBorrador - oficial.total) > TOLERANCIA) diferencias.push(`Total: borrador ${eur(totalBorrador)} / factura oficial ${eur(oficial.total)}`);
  const nifCliente = nifN(cliente?.nif);
  if (nifCliente && oficial.nif && nifCliente !== oficial.nif) diferencias.push(`NIF del cliente: app ${nifCliente} / factura oficial ${oficial.nif}`);
  return { encontrada: true, ambigua: false, coincide: diferencias.length === 0, diferencias, oficial };
}

/** ¿Lo facturado (facturas borrador EMITIDAS vinculadas a ese presupuesto) cubre su importe? */
export function presupuestoFacturado(presupuesto: any, facturas: any[]): { facturado: boolean; importeFacturado: number } {
  const importeFacturado = r2((facturas || [])
    .filter((f) => f && f.estado === 'emitida' && f.presupuesto_id === presupuesto?.id)
    .reduce((s, f) => s + r2(f.base_imponible ?? f.importe), 0));
  const importe = r2(presupuesto?.importe);
  return { facturado: importe > 0 && importeFacturado >= importe - TOLERANCIA, importeFacturado };
}
