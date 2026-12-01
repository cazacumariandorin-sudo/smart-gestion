import React, { useMemo, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { MobileSelect, MobileSelectItem } from '@/components/ui/MobileSelect';
import { Loader2, Plus, Search, Building2, X } from 'lucide-react';
import { DISCIPLINA_LABEL } from '@/lib/ingenieriaUtils';

const VACIO = {
  name: '',
  numero_proyecto: '',
  disciplina_ingenieria: '',
  proveedor_instalador: '',
  cliente_contratante_name: '',
  cliente_contratante_id: '',
  address: '',
  start_date: '',
  end_date: '',
  description: '',
};

const fecha = (v) => (v || '').slice(0, 10);

/**
 * Crea un proyecto de ingeniería (Obra con es_proyecto_ingenieria=true).
 * Permite partir de una obra ya existente en la app: al elegirla se rellenan
 * sus datos y la obra se incorpora al módulo. Si no existe, se crea la obra
 * automáticamente en Obras & Proyectos.
 */
export default function NuevoProyectoDialog({ open, onClose, onCreated }) {
  const qc = useQueryClient();
  const [form, setForm] = useState(VACIO);
  const [vinculada, setVinculada] = useState(null);
  const [q, setQ] = useState('');
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState('');

  const set = (k) => (e) => setForm(prev => ({ ...prev, [k]: e?.target ? e.target.value : e }));

  const { data: obras = [] } = useQuery({
    queryKey: ['ing-obras-catalogo'],
    queryFn: async () => base44.entities.Obra.filter({}, '-updated_date', 500),
    enabled: open,
  });

  const sugeridas = useMemo(() => {
    const t = q.trim().toLowerCase();
    const base = t
      ? obras.filter(o => [o.name, o.numero_proyecto, o.code, o.client_name, o.cliente_contratante_name]
        .filter(Boolean).join(' ').toLowerCase().includes(t))
      : obras;
    return base.slice(0, 8);
  }, [obras, q]);

  const cerrar = () => {
    setForm(VACIO); setVinculada(null); setQ(''); setError('');
    onClose();
  };

  const elegir = (o) => {
    setVinculada(o);
    setQ('');
    setError('');
    setForm({
      name: o.name || '',
      numero_proyecto: o.numero_proyecto || o.code || '',
      disciplina_ingenieria: o.disciplina_ingenieria || '',
      proveedor_instalador: o.proveedor_instalador || '',
      cliente_contratante_name: o.cliente_contratante_name || o.client_name || '',
      cliente_contratante_id: o.cliente_contratante_id || o.client_id || '',
      address: o.address || '',
      start_date: fecha(o.start_date),
      end_date: fecha(o.end_date),
      description: o.description || '',
    });
  };

  const desvincular = () => { setVinculada(null); setForm(VACIO); setQ(''); };

  const guardar = async () => {
    if (!form.name.trim()) { setError('El nombre del proyecto es obligatorio.'); return; }
    setGuardando(true); setError('');
    try {
      const datos = { ...form, name: form.name.trim() };
      Object.keys(datos).forEach(k => { if (datos[k] === '' || datos[k] == null) delete datos[k]; });

      let id;
      if (vinculada) {
        await base44.entities.Obra.update(vinculada.id, {
          ...datos,
          es_proyecto_ingenieria: true,
          ...(vinculada.estado_ingenieria ? {} : { estado_ingenieria: 'en_curso' }),
        });
        id = vinculada.id;
      } else {
        const rec = await base44.entities.Obra.create({
          ...datos,
          es_proyecto_ingenieria: true,
          estado_ingenieria: 'en_curso',
          status: 'activa',
        });
        id = rec.id;
      }

      qc.invalidateQueries({ queryKey: ['ing-obras'] });
      qc.invalidateQueries({ queryKey: ['ing-obras-catalogo'] });
      qc.invalidateQueries({ queryKey: ['obras-civiles'] });
      onCreated(id);
      cerrar();
    } catch (e) {
      setError(String(e?.message || e).slice(0, 200));
    } finally { setGuardando(false); }
  };

  return (
    <Dialog open={open} onOpenChange={v => !v && cerrar()}>
      <DialogContent className="max-w-lg max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Nuevo proyecto de ingeniería</DialogTitle>
        </DialogHeader>

        {vinculada ? (
          <div className="flex items-center gap-2 rounded-lg border border-teal-300 bg-teal-50 px-2.5 py-2 text-xs text-teal-800">
            <Building2 className="w-4 h-4 shrink-0" />
            <span className="flex-1 min-w-0 truncate">Vinculado a la obra existente: <strong>{vinculada.name?.trim()}</strong></span>
            <button onClick={desvincular} className="shrink-0 inline-flex items-center gap-1 text-teal-700 hover:text-teal-900">
              <X className="w-3.5 h-3.5" /> Quitar
            </button>
          </div>
        ) : (
          <div className="space-y-1.5">
            <Label>Buscar obra existente en la app</Label>
            <div className="relative">
              <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
              <Input value={q} onChange={e => setQ(e.target.value)} placeholder="Nombre, número de proyecto o cliente" className="pl-9" />
            </div>
            <div className="rounded-lg border border-border divide-y divide-border max-h-44 overflow-y-auto">
              {sugeridas.map(o => (
                <button
                  key={o.id}
                  onClick={() => elegir(o)}
                  className="w-full text-left px-2.5 py-2 hover:bg-muted/60 flex items-start gap-2 transition-colors"
                >
                  <Building2 className="w-4 h-4 text-teal-600 mt-0.5 shrink-0" />
                  <div className="flex-1 min-w-0">
                    <div className="text-sm font-medium truncate">{o.name?.trim() || 'Obra sin nombre'}</div>
                    <div className="text-[11px] text-muted-foreground truncate">
                      {o.numero_proyecto || o.code || 's/n'} · {o.cliente_contratante_name || o.client_name || 'sin cliente'}
                    </div>
                  </div>
                  <span className={`shrink-0 mt-0.5 text-[11px] px-1.5 py-0.5 rounded border ${o.es_proyecto_ingenieria ? 'border-emerald-200 bg-emerald-50 text-emerald-700' : 'border-teal-200 bg-teal-50 text-teal-700'}`}>
                    {o.es_proyecto_ingenieria ? 'En el módulo' : 'Vincular'}
                  </span>
                </button>
              ))}
              {sugeridas.length === 0 && (
                <div className="p-3 text-xs text-muted-foreground">
                  Ninguna obra coincide: completa los datos de abajo y se creará en Obras &amp; Proyectos.
                </div>
              )}
            </div>
            <p className="text-[11px] text-muted-foreground">
              Al elegir una obra se rellenan sus datos, incluido el cliente contratante. Si el proyecto no existe en la app, la obra se crea automáticamente en Obras &amp; Proyectos.
            </p>
          </div>
        )}

        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          <div className="md:col-span-2">
            <Label>Nombre del proyecto *</Label>
            <Input value={form.name} onChange={set('name')} placeholder="CIBA ZARAGOZA" className="mt-1" />
          </div>
          <div>
            <Label>Número de proyecto</Label>
            <Input value={form.numero_proyecto} onChange={set('numero_proyecto')} placeholder="PR11073-26" className="mt-1" />
          </div>
          <div>
            <Label>Disciplina</Label>
            <div className="mt-1">
              <MobileSelect value={form.disciplina_ingenieria} onValueChange={v => set('disciplina_ingenieria')(v)} placeholder="Sin disciplina" triggerClassName="w-full">
                {Object.entries(DISCIPLINA_LABEL).map(([k, v]) => <MobileSelectItem key={k} value={k}>{v}</MobileSelectItem>)}
              </MobileSelect>
            </div>
          </div>
          <div>
            <Label>Proveedor instalador</Label>
            <Input value={form.proveedor_instalador} onChange={set('proveedor_instalador')} placeholder="SIMANTEC S.L." className="mt-1" />
          </div>
          <div>
            <Label>Cliente contratante</Label>
            <Input value={form.cliente_contratante_name} onChange={set('cliente_contratante_name')} placeholder="Consistrol Álvarez y Asociados S.L." className="mt-1" />
          </div>
          <div className="md:col-span-2">
            <Label>Dirección de la obra</Label>
            <Input value={form.address} onChange={set('address')} className="mt-1" />
          </div>
          <div>
            <Label>Fecha de inicio</Label>
            <Input type="date" value={form.start_date} onChange={set('start_date')} className="mt-1" />
          </div>
          <div>
            <Label>Fecha de fin prevista</Label>
            <Input type="date" value={form.end_date} onChange={set('end_date')} className="mt-1" />
          </div>
          <div className="md:col-span-2">
            <Label>Alcance / descripción</Label>
            <textarea value={form.description} onChange={set('description')} rows={3} className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm mt-1" />
          </div>
        </div>

        {error && <div className="text-xs text-red-700 bg-red-50 border border-red-200 rounded-lg p-2">{error}</div>}

        <div className="flex items-center justify-end gap-2">
          <button onClick={cerrar} className="px-3 py-2 rounded-lg text-sm border border-border hover:bg-muted">Cancelar</button>
          <button onClick={guardar} disabled={guardando} className="inline-flex items-center gap-2 bg-primary text-primary-foreground px-4 py-2 rounded-lg text-sm font-medium disabled:opacity-50">
            {guardando ? <Loader2 className="w-4 h-4 animate-spin" /> : <Plus className="w-4 h-4" />}
            {guardando ? 'Guardando…' : vinculada ? 'Vincular obra' : 'Crear proyecto'}
          </button>
        </div>
      </DialogContent>
    </Dialog>
  );
}