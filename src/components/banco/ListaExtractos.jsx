import React from 'react';
import { FileSpreadsheet, ChevronRight, Loader2 } from 'lucide-react';

const ESTADOS = {
  analizando: { texto: 'Analizando', clase: 'border-amber-200 bg-amber-50 text-amber-800' },
  revision: { texto: 'Por revisar', clase: 'border-sky-200 bg-sky-50 text-sky-800' },
  cerrado: { texto: 'Cerrado', clase: 'border-emerald-200 bg-emerald-50 text-emerald-700' },
  purgado: { texto: 'Datos eliminados', clase: 'border-border bg-muted text-muted-foreground' },
  error: { texto: 'Error', clase: 'border-red-200 bg-red-50 text-red-700' },
};

function fechaCorta(valor) {
  if (!valor) return '';
  const d = new Date(valor);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleDateString('es-ES', { day: '2-digit', month: 'short', year: 'numeric' });
}

/** Listado de extractos cargados con su estado de revisión. */
export default function ListaExtractos({ extractos = [], cargando, onAbrir, titulo = 'Extractos cargados' }) {
  if (cargando) {
    return (
      <p className="text-xs text-muted-foreground inline-flex items-center gap-1.5">
        <Loader2 className="w-3.5 h-3.5 animate-spin" /> Cargando extractos…
      </p>
    );
  }

  if (extractos.length === 0) {
    return <p className="text-xs text-muted-foreground">Todavía no hay extractos cargados.</p>;
  }

  return (
    <div className="space-y-2">
      <h3 className="text-sm font-semibold">{titulo}</h3>
      {extractos.map((e) => {
        const estado = ESTADOS[e.estado] || ESTADOS.revision;
        const abrible = e.estado === 'revision' || e.estado === 'cerrado';
        return (
          <button
            key={e.id}
            type="button"
            onClick={() => abrible && onAbrir?.(e)}
            disabled={!abrible}
            className={`w-full text-left rounded-lg border border-border bg-card p-3 flex items-center gap-3 ${abrible ? 'hover:bg-accent/40' : 'opacity-70'}`}
          >
            <FileSpreadsheet className="w-4 h-4 text-sky-600 shrink-0" />
            <div className="min-w-0 flex-1">
              <p className="text-sm font-medium truncate">{e.archivo_nombre || 'Extracto'}</p>
              <p className="text-[11px] text-muted-foreground truncate">
                {[e.banco, e.periodo_desde && e.periodo_hasta ? `${fechaCorta(e.periodo_desde)} – ${fechaCorta(e.periodo_hasta)}` : '', `${e.movimientos_total || 0} movimiento(s)`]
                  .filter(Boolean).join(' · ')}
              </p>
              {e.resumen && <p className="text-[11px] text-muted-foreground line-clamp-2 mt-0.5">{e.resumen}</p>}
            </div>
            <span className={`text-[11px] px-2 py-0.5 rounded border shrink-0 ${estado.clase}`}>{estado.texto}</span>
            {abrible && <ChevronRight className="w-4 h-4 text-muted-foreground shrink-0" />}
          </button>
        );
      })}
    </div>
  );
}