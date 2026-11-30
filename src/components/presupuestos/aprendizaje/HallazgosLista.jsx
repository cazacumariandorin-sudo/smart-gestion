import { useState } from 'react';
import { base44 } from '@/api/base44Client';
import { useAuth } from '@/lib/AuthContext';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Check, X, Pencil, Loader2 } from 'lucide-react';
import { cn } from '@/lib/utils';
import { toast } from 'sonner';
import { SEVERIDAD, ESTADO_HALLAZGO } from './constantes';

/**
 * Hallazgos del análisis con su evidencia. Cada uno se confirma, se corrige
 * (con una nota) o se descarta; la decisión queda guardada en el análisis.
 */
export default function HallazgosLista({ analisis, onActualizar }) {
  const { user } = useAuth();
  const [guardando, setGuardando] = useState(null);
  const [corrigiendo, setCorrigiendo] = useState(null);
  const [nota, setNota] = useState('');

  const hallazgos = analisis?.hallazgos || [];

  const decidir = async (hallazgo, estado, texto = '') => {
    setGuardando(hallazgo.id);
    const actualizados = hallazgos.map((h) => (h.id === hallazgo.id
      ? {
        ...h,
        estado_revision: estado,
        nota_revision: texto || h.nota_revision || '',
        revisado_por: user?.email || '',
        revisado_en: new Date().toISOString(),
      }
      : h));
    const todosRevisados = actualizados.every((h) => (h.estado_revision || 'pendiente') !== 'pendiente');
    try {
      await base44.entities.AnalisisPresupuestoDocumento.update(analisis.id, {
        hallazgos: actualizados,
        estado: todosRevisados ? 'revisado' : 'borrador',
      });
      onActualizar({ ...analisis, hallazgos: actualizados, estado: todosRevisados ? 'revisado' : 'borrador' });
      setCorrigiendo(null);
      setNota('');
    } catch (e) {
      toast.error('No se pudo guardar la decisión: ' + (e?.message || 'error desconocido'));
    } finally {
      setGuardando(null);
    }
  };

  if (!hallazgos.length) {
    return (
      <p className="rounded-lg bg-green-50 px-3 py-2 text-sm text-green-700">
        No se han detectado incoherencias en la lectura del documento.
      </p>
    );
  }

  return (
    <div className="space-y-2">
      {hallazgos.map((h) => {
        const estado = h.estado_revision || 'pendiente';
        return (
          <div key={h.id} className="rounded-xl border p-3">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-1.5">
                  <Badge className={cn(SEVERIDAD[h.severidad] || SEVERIDAD.baja)}>{h.severidad}</Badge>
                  <p className="text-sm font-semibold">{h.titulo}</p>
                </div>
                <p className="mt-1 text-xs text-muted-foreground">{h.detalle}</p>
              </div>
              <Badge className={cn('shrink-0', ESTADO_HALLAZGO[estado])}>{estado}</Badge>
            </div>

            {h.evidencia?.length > 0 && (
              <ul className="mt-2 space-y-0.5 rounded-lg bg-muted/40 p-2 text-[11px] text-muted-foreground">
                {h.evidencia.map((e, i) => <li key={i} className="truncate">{e}</li>)}
              </ul>
            )}

            {h.nota_revision && (
              <p className="mt-2 text-[11px] text-amber-700">Corrección: {h.nota_revision}</p>
            )}

            {corrigiendo === h.id ? (
              <div className="mt-2 space-y-1.5">
                <textarea
                  value={nota}
                  onChange={(e) => setNota(e.target.value)}
                  rows={2}
                  placeholder="Qué hay que corregir y por qué"
                  className="w-full rounded-md border border-input bg-background px-2 py-1.5 text-xs"
                />
                <div className="flex gap-1.5">
                  <Button size="sm" className="h-7 text-xs" disabled={!nota.trim() || guardando === h.id} onClick={() => decidir(h, 'corregido', nota.trim())}>
                    {guardando === h.id ? <Loader2 className="w-3 h-3 animate-spin" /> : 'Guardar corrección'}
                  </Button>
                  <Button size="sm" variant="ghost" className="h-7 text-xs" onClick={() => { setCorrigiendo(null); setNota(''); }}>
                    Cancelar
                  </Button>
                </div>
              </div>
            ) : (
              <div className="mt-2 flex flex-wrap gap-1.5">
                {estado !== 'confirmado' && (
                  <Button size="sm" variant="outline" className="h-7 gap-1 text-xs" disabled={guardando === h.id} onClick={() => decidir(h, 'confirmado')}>
                    <Check className="w-3 h-3" /> Confirmar
                  </Button>
                )}
                <Button size="sm" variant="outline" className="h-7 gap-1 text-xs" disabled={guardando === h.id} onClick={() => { setCorrigiendo(h.id); setNota(h.nota_revision || ''); }}>
                  <Pencil className="w-3 h-3" /> Corregir
                </Button>
                {estado !== 'descartado' && (
                  <Button size="sm" variant="ghost" className="h-7 gap-1 text-xs" disabled={guardando === h.id} onClick={() => decidir(h, 'descartado')}>
                    <X className="w-3 h-3" /> Descartar
                  </Button>
                )}
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}