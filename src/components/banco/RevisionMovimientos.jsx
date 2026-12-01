import React, { useEffect, useState } from 'react';
import { base44 } from '@/api/base44Client';
import { Button } from '@/components/ui/button';
import { ArrowLeft, Check, X, Loader2, FileText } from 'lucide-react';
import { toast } from 'sonner';

const TIPO_TEXTO = { nomina: 'Nómina', factura: 'Factura', ticket: 'Ticket', gasto: 'Gasto', ninguna: 'Sin coincidencia' };

const euros = (v) => `${Number(v || 0).toLocaleString('es-ES', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} €`;
const fechaCorta = (v) => {
  const d = new Date(v);
  return Number.isNaN(d.getTime()) ? (v || '') : d.toLocaleDateString('es-ES', { day: '2-digit', month: '2-digit', year: 'numeric' });
};

/** Revisión humana de los movimientos de un extracto y de sus coincidencias. */
export default function RevisionMovimientos({ extracto, onVolver, onCambio }) {
  const [movimientos, setMovimientos] = useState([]);
  const [cargando, setCargando] = useState(true);
  const [decidiendo, setDecidiendo] = useState('');

  const cargar = async () => {
    setCargando(true);
    try {
      const { items = [] } = await base44.entities.MovimientoBancario.filter(
        { extracto_id: extracto.id },
        { sort: 'fecha', limit: 300 }
      );
      setMovimientos(items);
    } finally {
      setCargando(false);
    }
  };

  useEffect(() => { cargar(); }, [extracto.id]);

  const decidir = async (movimiento, decision) => {
    setDecidiendo(movimiento.id);
    try {
      await base44.functions.invoke('decidirMovimientoBancario', { movimiento_id: movimiento.id, decision });
      setMovimientos((prev) => prev.map((m) => (m.id === movimiento.id
        ? { ...m, estado: decision === 'confirmar' ? 'conciliado' : 'descartado' }
        : m)));
      onCambio?.();
    } catch (err) {
      toast.error(err?.response?.data?.error || err.message || 'No se pudo registrar la decisión');
    } finally {
      setDecidiendo('');
    }
  };

  const pendientes = movimientos.filter((m) => m.estado === 'pendiente').length;

  return (
    <div className="space-y-3">
      <div className="flex items-center gap-2">
        <Button variant="ghost" size="sm" onClick={onVolver} className="gap-1.5">
          <ArrowLeft className="w-4 h-4" /> Extractos
        </Button>
        <div className="min-w-0 flex-1">
          <p className="text-sm font-semibold truncate">{extracto.archivo_nombre}</p>
          <p className="text-[11px] text-muted-foreground">
            {movimientos.length} movimiento(s) · {pendientes} por decidir
          </p>
        </div>
      </div>

      {cargando ? (
        <p className="text-xs text-muted-foreground inline-flex items-center gap-1.5">
          <Loader2 className="w-3.5 h-3.5 animate-spin" /> Cargando movimientos…
        </p>
      ) : movimientos.length === 0 ? (
        <p className="text-xs text-muted-foreground">Este extracto no tiene movimientos guardados.</p>
      ) : (
        movimientos.map((m) => {
          const propuesta = m.propuesta || {};
          const hayCoincidencia = propuesta.tipo_registro && propuesta.tipo_registro !== 'ninguna';
          return (
            <div key={m.id} className="rounded-lg border border-border bg-card p-3 space-y-2">
              <div className="flex items-start gap-2">
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-medium truncate">{m.concepto || 'Movimiento sin concepto'}</p>
                  <p className="text-[11px] text-muted-foreground truncate">
                    {fechaCorta(m.fecha)}{m.contraparte ? ` · ${m.contraparte}` : ''}{m.referencia ? ` · ${m.referencia}` : ''}
                  </p>
                </div>
                <span className={`text-sm font-semibold shrink-0 ${m.signo === 'abono' ? 'text-emerald-700' : 'text-foreground'}`}>
                  {m.signo === 'abono' ? '+' : '−'}{euros(m.importe)}
                </span>
              </div>

              <div className="rounded-md border border-border bg-muted/40 p-2 space-y-1">
                <p className="text-[11px] font-medium inline-flex items-center gap-1.5">
                  <FileText className="w-3 h-3" />
                  {TIPO_TEXTO[propuesta.tipo_registro] || 'Sin coincidencia'}
                  {hayCoincidencia && propuesta.confianza ? ` · ${Math.round(propuesta.confianza * 100)}%` : ''}
                </p>
                {hayCoincidencia && propuesta.etiqueta && (
                  <p className="text-[11px] text-muted-foreground">{propuesta.etiqueta}</p>
                )}
                {(propuesta.evidencia || []).length > 0 && (
                  <ul className="text-[11px] text-muted-foreground list-disc pl-4">
                    {propuesta.evidencia.map((e, i) => <li key={i}>{e}</li>)}
                  </ul>
                )}
                {propuesta.motivo && <p className="text-[11px] text-muted-foreground italic">{propuesta.motivo}</p>}
              </div>

              {m.estado === 'pendiente' ? (
                <div className="flex items-center gap-2">
                  <Button
                    size="sm"
                    variant={hayCoincidencia ? 'default' : 'outline'}
                    onClick={() => decidir(m, 'confirmar')}
                    disabled={!hayCoincidencia || decidiendo === m.id}
                    className="gap-1"
                  >
                    {decidiendo === m.id ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Check className="w-3.5 h-3.5" />}
                    Confirmar
                  </Button>
                  <Button size="sm" variant="ghost" onClick={() => decidir(m, 'descartar')} disabled={decidiendo === m.id} className="gap-1">
                    <X className="w-3.5 h-3.5" /> Descartar
                  </Button>
                </div>
              ) : (
                <span className={`text-[11px] px-2 py-0.5 rounded border inline-block ${m.estado === 'conciliado' ? 'border-emerald-200 bg-emerald-50 text-emerald-700' : 'border-border bg-muted text-muted-foreground'}`}>
                  {m.estado === 'conciliado' ? 'Conciliado' : 'Descartado'}
                </span>
              )}
            </div>
          );
        })
      )}
    </div>
  );
}