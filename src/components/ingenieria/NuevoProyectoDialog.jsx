import React, { useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { MobileSelect, MobileSelectItem } from '@/components/ui/MobileSelect';
import { Loader2, Plus } from 'lucide-react';
import { DISCIPLINA_LABEL } from '@/lib/ingenieriaUtils';

const VACIO = {
  name: '',
  numero_proyecto: '',
  disciplina_ingenieria: '',
  proveedor_instalador: '',
  cliente_contratante_name: '',
  address: '',
  start_date: '',
  end_date: '',
  description: '',
};

/**
 * Crea un proyecto de ingeniería nuevo (Obra con es_proyecto_ingenieria=true)
 * y lo deja seleccionado en el dashboard.
 */
export default function NuevoProyectoDialog({ open, onClose, onCreated }) {
  const qc = useQueryClient();
  const [form, setForm] = useState(VACIO);
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState('');

  const set = (k) => (e) => setForm(prev => ({ ...prev, [k]: e?.target ? e.target.value : e }));

  const cerrar = () => { setForm(VACIO); setError(''); onClose(); };

  const guardar = async () => {
    if (!form.name.trim()) { setError('El nombre del proyecto es obligatorio.'); return; }
    setGuardando(true); setError('');
    try {
      const rec = await base44.entities.Obra.create({
        ...form,
        name: form.name.trim(),
        es_proyecto_ingenieria: true,
        estado_ingenieria: 'en_curso',
        status: 'activa',
      });
      qc.invalidateQueries({ queryKey: ['ing-obras'] });
      qc.invalidateQueries({ queryKey: ['ing-obras-catalogo'] });
      onCreated(rec.id);
      setForm(VACIO);
      onClose();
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
            {guardando ? 'Creando…' : 'Crear proyecto'}
          </button>
        </div>
      </DialogContent>
    </Dialog>
  );
}