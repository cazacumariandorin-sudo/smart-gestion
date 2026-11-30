import { useState } from 'react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Check, X, RotateCcw, ChevronDown } from 'lucide-react';
import { cn } from '@/lib/utils';
import { eur, ESTADO_PATRON } from './constantes';

/**
 * Lista de patrones aprendidos. Cada patrón es una sugerencia revisable:
 * se confirma o se descarta, y nunca cambia un presupuesto por sí mismo.
 */
export default function PatronesLista({ patrones = [], onRevisar, guardando = false }) {
  const [abierto, setAbierto] = useState(null);

  if (!patrones.length) {
    return (
      <p className="py-8 text-center text-sm text-muted-foreground">
        Todavía no hay patrones. Analiza el histórico para aprenderlos.
      </p>
    );
  }

  return (
    <div className="divide-y rounded-xl border">
      {patrones.map((p) => {
        const estado = p.estado_revision || 'pendiente';
        const expandido = abierto === p.id;
        return (
          <div key={p.id} className="p-3">
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0 flex-1">
                <p className="text-sm font-medium leading-snug">{p.descripcion_display}</p>
                <div className="mt-1 flex flex-wrap items-center gap-1.5 text-[11px] text-muted-foreground">
                  <Badge variant="outline" className="font-mono text-[10px]">{p.unidad}</Badge>
                  <span>{p.veces_aparece} {p.veces_aparece === 1 ? 'vez' : 'veces'} en presupuestos</span>
                  <span>·</span>
                  <span>confianza {Math.round((p.confianza || 0) * 100)}%</span>
                  {p.codigo ? <><span>·</span><span className="font-mono">{p.codigo}</span></> : null}
                </div>
                <div className="mt-1 text-xs">
                  {p.precio_muestra > 0
                    ? <span className="font-medium">{eur(p.precio_medio)}<span className="font-normal text-muted-foreground"> · rango {eur(p.precio_min)} – {eur(p.precio_max)}</span></span>
                    : <span className="text-amber-600">Sin precio en el origen</span>}
                </div>
              </div>
              <Badge className={cn('shrink-0', ESTADO_PATRON[estado])}>{estado}</Badge>
            </div>

            <div className="mt-2 flex flex-wrap items-center gap-1.5">
              {estado === 'pendiente' && (
                <>
                  <Button size="sm" variant="outline" className="h-7 gap-1 text-xs" disabled={guardando} onClick={() => onRevisar(p, 'confirmado')}>
                    <Check className="w-3 h-3" /> Confirmar
                  </Button>
                  <Button size="sm" variant="outline" className="h-7 gap-1 text-xs" disabled={guardando} onClick={() => onRevisar(p, 'descartado')}>
                    <X className="w-3 h-3" /> Descartar
                  </Button>
                </>
              )}
              {estado === 'confirmado' && (
                <Button size="sm" variant="outline" className="h-7 gap-1 text-xs" disabled={guardando} onClick={() => onRevisar(p, 'descartado')}>
                  <X className="w-3 h-3" /> Descartar
                </Button>
              )}
              {estado === 'descartado' && (
                <Button size="sm" variant="outline" className="h-7 gap-1 text-xs" disabled={guardando} onClick={() => onRevisar(p, 'pendiente')}>
                  <RotateCcw className="w-3 h-3" /> Volver a revisar
                </Button>
              )}
              {(p.fuentes?.length > 0 || p.clientes?.length > 0) && (
                <Button size="sm" variant="ghost" className="h-7 gap-1 text-xs" onClick={() => setAbierto(expandido ? null : p.id)}>
                  <ChevronDown className={cn('w-3 h-3 transition-transform', expandido && 'rotate-180')} /> Evidencia
                </Button>
              )}
            </div>

            {expandido && (
              <div className="mt-2 space-y-1 rounded-lg bg-muted/40 p-2 text-[11px]">
                {(p.fuentes || []).map((f, i) => (
                  <div key={i} className="flex justify-between gap-2">
                    <span className="truncate">{f.codigo_registro || 'Presupuesto'} · {f.cliente_name || 'sin cliente'}</span>
                    <span className="shrink-0 text-muted-foreground">{f.fecha || ''} {f.precio_unitario ? `· ${eur(f.precio_unitario)}` : ''}</span>
                  </div>
                ))}
                {p.clientes?.length > 0 && (
                  <p className="pt-1 text-muted-foreground">Clientes: {p.clientes.join(', ')}</p>
                )}
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}