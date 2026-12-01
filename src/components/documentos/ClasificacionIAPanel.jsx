import React, { useEffect, useState } from 'react';
import { base44 } from '@/api/base44Client';
import { useQueryClient } from '@tanstack/react-query';
import { Button } from '@/components/ui/button';
import { Sparkles, Loader2, CheckCircle2, AlertCircle, FolderInput } from 'lucide-react';
import { toast } from 'sonner';

const LOTE = 10;
const MAX_VUELTAS = 60;

/**
 * Clasificación automática de toda la documentación guardada en la app.
 * Lee cada archivo con IA y corrige el tipo, el número, la revisión, la fecha,
 * el proveedor y el nombre original del documento.
 */
export default function ClasificacionIAPanel() {
  const qc = useQueryClient();
  const [estado, setEstado] = useState(null); // { total, pendientes, sin_archivo }
  const [cargando, setCargando] = useState(true);
  const [ejecutando, setEjecutando] = useState(false);
  const [ubicando, setUbicando] = useState(false);
  const [progreso, setProgreso] = useState(null); // { hechos, total, errores }
  const [error, setError] = useState('');

  const cargarEstado = async () => {
    try {
      const res = await base44.functions.invoke('clasificarDocumentacionIA', { accion: 'contar' });
      setEstado(res.data);
      setError('');
    } catch (e) {
      setError(e?.response?.data?.error || e.message || 'No se pudo consultar la documentación');
    } finally {
      setCargando(false);
    }
  };

  useEffect(() => { cargarEstado(); }, []);

  const clasificar = async () => {
    setEjecutando(true);
    setError('');
    const total = estado?.pendientes || 0;
    setProgreso({ hechos: 0, total, errores: 0 });
    let hechos = 0;
    let errores = 0;
    try {
      for (let i = 0; i < MAX_VUELTAS; i++) {
        const res = await base44.functions.invoke('clasificarDocumentacionIA', { limite: LOTE });
        const d = res.data || {};
        hechos += d.procesados || 0;
        errores += (d.errores || []).length;
        setProgreso({ hechos, total: total || hechos, errores });
        if (!d.restantes) break;
      }
      toast.success('Clasificación completada', {
        description: `${hechos} documento(s) revisados${errores ? ` · ${errores} con error` : ''}`,
      });
      ['ing-docs', 'drawings-ing-docs', 'manuales-ing-docs'].forEach(k => qc.invalidateQueries({ queryKey: [k] }));
      await cargarEstado();
    } catch (e) {
      setError(e?.response?.data?.error || e.message || 'La clasificación se interrumpió');
    } finally {
      setEjecutando(false);
    }
  };

  // Asigna a cada documento el módulo que le corresponde (planos, manuales,
  // fotos, nóminas, gastos, ingeniería) sin volver a leer los archivos.
  const ubicar = async () => {
    setUbicando(true);
    setError('');
    try {
      const res = await base44.functions.invoke('clasificarDocumentacionIA', { accion: 'ubicar' });
      const d = res.data || {};
      toast.success('Documentación organizada', {
        description: `${d.movidos || 0} documento(s) movidos a su módulo${d.sin_ubicar ? ` · ${d.sin_ubicar} sin datos para ubicar` : ''}`,
      });
      ['ing-docs', 'drawings-ing-docs', 'manuales-ing-docs'].forEach(k => qc.invalidateQueries({ queryKey: [k] }));
      await cargarEstado();
    } catch (e) {
      setError(e?.response?.data?.error || e.message || 'No se pudo organizar la documentación');
    } finally {
      setUbicando(false);
    }
  };

  const pct = progreso && progreso.total > 0 ? Math.round((progreso.hechos / progreso.total) * 100) : 0;

  return (
    <div className="bg-card border border-border rounded-xl p-4 space-y-3 mb-4">
      <div className="flex items-start gap-2">
        <div className="p-1.5 rounded-lg bg-indigo-50 dark:bg-indigo-950/30 border border-indigo-200 dark:border-indigo-800">
          <Sparkles className="w-4 h-4 text-indigo-600" />
        </div>
        <div className="min-w-0 flex-1">
          <h3 className="font-semibold text-sm">Clasificación automática de documentación</h3>
          <p className="text-xs text-muted-foreground">
            Analiza con IA todos los documentos guardados y corrige el tipo, el número, la revisión, la fecha, el proveedor y el nombre. Además comprueba si cada documento está en su módulo (planos, manuales, fotos, nóminas, gastos, ingeniería) y lo mueve al que le corresponde.
          </p>
        </div>
      </div>

      <div className="flex items-center gap-2 flex-wrap text-xs">
        {cargando ? (
          <span className="inline-flex items-center gap-1.5 text-muted-foreground"><Loader2 className="w-3.5 h-3.5 animate-spin" /> Consultando documentación…</span>
        ) : estado ? (
          <>
            <span className="px-2 py-0.5 rounded border border-border bg-muted">{estado.total} documento(s) en total</span>
            <span className={`px-2 py-0.5 rounded border ${estado.pendientes > 0 ? 'border-amber-200 bg-amber-50 text-amber-800' : 'border-emerald-200 bg-emerald-50 text-emerald-700'}`}>
              {estado.pendientes > 0 ? `${estado.pendientes} pendientes de revisar` : 'Todo clasificado'}
            </span>
            {estado.sin_archivo > 0 && (
              <span className="px-2 py-0.5 rounded border border-border bg-muted text-muted-foreground">{estado.sin_archivo} sin archivo</span>
            )}
            <span className="px-2 py-0.5 rounded border border-border bg-muted text-muted-foreground">
              {estado.reubicados || 0} reubicado(s)
            </span>
            {estado.sin_ubicar > 0 && (
              <span className="px-2 py-0.5 rounded border border-amber-200 bg-amber-50 text-amber-800">{estado.sin_ubicar} sin ubicar</span>
            )}
          </>
        ) : null}
      </div>

      {progreso && (
        <div className="space-y-1">
          <div className="h-1.5 rounded-full bg-muted overflow-hidden">
            <div className="h-full bg-indigo-500 transition-all" style={{ width: `${pct}%` }} />
          </div>
          <p className="text-[11px] text-muted-foreground">
            {progreso.hechos} de {progreso.total} revisados{progreso.errores > 0 ? ` · ${progreso.errores} con error` : ''}
          </p>
        </div>
      )}

      <div className="flex items-center gap-2 flex-wrap">
        <Button size="sm" onClick={clasificar} disabled={ejecutando || cargando || !estado?.pendientes} className="gap-1.5">
          {ejecutando ? <Loader2 className="w-4 h-4 animate-spin" /> : <Sparkles className="w-4 h-4" />}
          {ejecutando ? 'Clasificando…' : `Clasificar ${estado?.pendientes || 0} documento(s)`}
        </Button>
        <Button size="sm" variant="outline" onClick={ubicar} disabled={ubicando || cargando} className="gap-1.5">
          {ubicando ? <Loader2 className="w-4 h-4 animate-spin" /> : <FolderInput className="w-4 h-4" />}
          {ubicando ? 'Organizando…' : 'Revisar ubicación por módulos'}
        </Button>
        {!ejecutando && estado?.pendientes === 0 && (
          <span className="text-xs text-emerald-700 inline-flex items-center gap-1"><CheckCircle2 className="w-3.5 h-3.5" /> No queda nada por clasificar</span>
        )}
      </div>

      {error && (
        <p className="text-xs text-red-700 flex items-start gap-1.5"><AlertCircle className="w-3.5 h-3.5 shrink-0 mt-0.5" />{error}</p>
      )}
    </div>
  );
}