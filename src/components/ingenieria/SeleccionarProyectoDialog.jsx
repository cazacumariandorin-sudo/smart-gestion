import React, { useMemo, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Search, Building2, Check, Loader2, PlusCircle } from 'lucide-react';
import { DISCIPLINA_LABEL } from '@/lib/ingenieriaUtils';

/**
 * Selecciona el proyecto de ingeniería sobre el que trabaja el dashboard.
 * Lista todas las obras del espacio y permite incorporar al módulo las que
 * todavía no estaban marcadas como proyecto de ingeniería.
 */
export default function SeleccionarProyectoDialog({ open, onClose, onSelect }) {
  const qc = useQueryClient();
  const [q, setQ] = useState('');
  const [guardando, setGuardando] = useState(null);

  const { data: obras = [], isLoading } = useQuery({
    queryKey: ['ing-obras-catalogo'],
    queryFn: async () => base44.entities.Obra.filter({}, '-updated_date', 500),
    enabled: open,
  });

  const filtradas = useMemo(() => {
    const t = q.trim().toLowerCase();
    const base = t
      ? obras.filter(o => [o.name, o.numero_proyecto, o.code, o.client_name]
        .filter(Boolean).join(' ').toLowerCase().includes(t))
      : obras;
    return [...base].sort((a, b) => (a.name || '').localeCompare(b.name || ''));
  }, [obras, q]);

  const elegir = async (o) => {
    if (o.es_proyecto_ingenieria) { onSelect(o.id); onClose(); return; }
    setGuardando(o.id);
    try {
      await base44.entities.Obra.update(o.id, { es_proyecto_ingenieria: true });
      qc.invalidateQueries({ queryKey: ['ing-obras'] });
      qc.invalidateQueries({ queryKey: ['ing-obras-catalogo'] });
      onSelect(o.id);
      onClose();
    } finally { setGuardando(null); }
  };

  return (
    <Dialog open={open} onOpenChange={v => !v && onClose()}>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle>Seleccionar proyecto</DialogTitle>
        </DialogHeader>

        <div className="relative">
          <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
          <Input value={q} onChange={e => setQ(e.target.value)} placeholder="Buscar por nombre, número o cliente" className="pl-9" />
        </div>

        <div className="max-h-[55vh] overflow-y-auto -mx-1 px-1 divide-y divide-border">
          {isLoading && <div className="p-6 text-center text-sm text-muted-foreground">Cargando obras…</div>}
          {!isLoading && filtradas.length === 0 && (
            <div className="p-6 text-center text-sm text-muted-foreground">Ninguna obra coincide con la búsqueda.</div>
          )}
          {filtradas.map(o => (
            <button
              key={o.id}
              onClick={() => elegir(o)}
              disabled={!!guardando}
              className="w-full text-left p-3 hover:bg-muted/60 rounded-lg transition-colors flex items-start gap-3 disabled:opacity-60"
            >
              <Building2 className="w-4 h-4 text-teal-600 mt-0.5 shrink-0" />
              <div className="flex-1 min-w-0">
                <div className="text-sm font-medium truncate">{o.name?.trim() || 'Obra sin nombre'}</div>
                <div className="text-xs text-muted-foreground truncate">
                  {o.numero_proyecto || o.code || 's/n'} · {DISCIPLINA_LABEL[o.disciplina_ingenieria] || 'sin disciplina'}
                  {o.client_name ? ` · ${o.client_name}` : ''}
                </div>
              </div>
              <span className="shrink-0 mt-0.5">
                {guardando === o.id ? <Loader2 className="w-4 h-4 animate-spin text-teal-600" />
                  : o.es_proyecto_ingenieria
                    ? <span className="inline-flex items-center gap-1 text-[11px] px-1.5 py-0.5 rounded border border-emerald-200 bg-emerald-50 text-emerald-700"><Check className="w-3 h-3" />En el módulo</span>
                    : <span className="inline-flex items-center gap-1 text-[11px] px-1.5 py-0.5 rounded border border-teal-200 bg-teal-50 text-teal-700"><PlusCircle className="w-3 h-3" />Añadir</span>}
              </span>
            </button>
          ))}
        </div>

        <p className="text-xs text-muted-foreground">
          Las obras que no están en el módulo se incorporan al seleccionarlas: pasan a ser proyecto de ingeniería y aparecen en el dashboard.
        </p>
      </DialogContent>
    </Dialog>
  );
}