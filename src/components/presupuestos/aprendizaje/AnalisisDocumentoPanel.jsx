import { useRef, useState } from 'react';
import { base44 } from '@/api/base44Client';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Upload, Loader2, AlertCircle, FileSpreadsheet, FileText, Save, RotateCcw } from 'lucide-react';
import { toast } from 'sonner';
import LineasExtraidasTabla from './LineasExtraidasTabla';
import HallazgosLista from './HallazgosLista';
import { eur, clavePatron, normalizarTexto } from './constantes';

/**
 * Análisis de un documento, separado por formato.
 *  - PDF: se lee con IA y se marcan los datos que no constan.
 *  - Excel: se leen las celdas tal cual, sin interpretación.
 * El resultado se guarda como análisis y no crea ningún presupuesto.
 */
export default function AnalisisDocumentoPanel({ tipo }) {
  const esPdf = tipo === 'pdf';
  const inputRef = useRef(null);
  const [analisis, setAnalisis] = useState(null);
  const [cargando, setCargando] = useState(false);
  const [error, setError] = useState('');
  const [guardandoPatrones, setGuardandoPatrones] = useState(false);

  const procesar = async (file) => {
    setCargando(true);
    setError('');
    setAnalisis(null);
    try {
      const { file_uri } = await base44.integrations.Core.UploadPrivateFile({ file });
      const r = await base44.functions.invoke('analizarDocumentoPresupuesto', {
        file_url: file_uri,
        file_name: file.name,
        file_tipo: file.type,
      });
      setAnalisis(r.data?.analisis || null);
    } catch (e) {
      setError(e?.response?.data?.error || e?.message || 'No se pudo analizar el documento');
    } finally {
      setCargando(false);
    }
  };

  const guardarPatrones = async () => {
    const partidas = (analisis?.lineas || []).filter((l) => l.tipo_fila === 'partida' && l.descripcion);
    if (!partidas.length) return;
    setGuardandoPatrones(true);
    try {
      const existentes = await base44.entities.PatronPresupuesto.list('-veces_aparece', 2000);
      const claves = new Set(existentes.map((p) => p.clave));
      const nuevos = [];
      for (const linea of partidas) {
        const clave = clavePatron(linea.descripcion, linea.unidad);
        if (!clave || claves.has(clave)) continue;
        claves.add(clave);
        nuevos.push({
          clave,
          descripcion_normalizada: normalizarTexto(linea.descripcion).slice(0, 100),
          descripcion_display: linea.descripcion.slice(0, 300),
          unidad: linea.unidad,
          capitulo: linea.capitulo || '',
          codigo: linea.codigo || '',
          veces_aparece: 1,
          precio_muestra: linea.precio_unitario !== null ? 1 : 0,
          ...(linea.precio_unitario !== null ? {
            precio_medio: linea.precio_unitario,
            precio_min: linea.precio_unitario,
            precio_max: linea.precio_unitario,
            precio_ultimo: linea.precio_unitario,
            variabilidad: 0,
          } : {}),
          fuentes: [],
          clientes: [],
          origen: 'documento',
          confianza: 0.3,
          estado_revision: 'pendiente',
          activo: true,
          generado_en: new Date().toISOString(),
        });
      }
      if (nuevos.length) await base44.entities.PatronPresupuesto.bulkCreate(nuevos);
      await base44.entities.AnalisisPresupuestoDocumento.update(analisis.id, { patrones_guardados: nuevos.length });
      setAnalisis({ ...analisis, patrones_guardados: nuevos.length });
      toast.success(nuevos.length
        ? `${nuevos.length} partidas guardadas como patrón (pendientes de revisar)`
        : 'Todas las partidas ya tenían patrón');
    } catch (e) {
      toast.error('No se pudieron guardar los patrones: ' + (e?.message || 'error desconocido'));
    } finally {
      setGuardandoPatrones(false);
    }
  };

  const totales = analisis?.totales || {};

  return (
    <div className="space-y-4">
      <div className="rounded-xl border bg-muted/20 p-3">
        <p className="text-sm font-medium flex items-center gap-1.5">
          {esPdf ? <FileText className="w-4 h-4" /> : <FileSpreadsheet className="w-4 h-4" />}
          {esPdf ? 'Análisis de un PDF' : 'Análisis de un Excel'}
        </p>
        <p className="mt-1 text-[11px] text-muted-foreground">
          {esPdf
            ? 'Se leen las páginas del PDF y se marcan los datos que no constan. No se rellena ningún precio ni cantidad que no esté impreso.'
            : 'Se leen las celdas del libro hoja por hoja, tal cual, sin interpretación. No se rellena ningún precio ni cantidad que no esté en una celda.'}
        </p>
      </div>

      <input
        ref={inputRef}
        type="file"
        accept={esPdf ? '.pdf' : '.xlsx,.xls,.csv'}
        className="hidden"
        onChange={(e) => { const f = e.target.files?.[0]; if (f) procesar(f); e.target.value = ''; }}
      />

      {!analisis && (
        <div
          className="cursor-pointer rounded-xl border-2 border-dashed p-5 text-center transition-colors hover:border-primary hover:bg-accent/30"
          onClick={() => !cargando && inputRef.current?.click()}
        >
          {cargando ? (
            <div className="flex flex-col items-center gap-2">
              <Loader2 className="w-6 h-6 animate-spin text-primary" />
              <p className="text-sm font-medium text-primary">Analizando el documento…</p>
              <p className="text-[11px] text-muted-foreground">Un PDF de 15 páginas puede tardar medio minuto</p>
            </div>
          ) : error ? (
            <div className="flex flex-col items-center gap-1.5">
              <AlertCircle className="w-6 h-6 text-destructive" />
              <p className="text-sm font-medium text-destructive">{error}</p>
              <p className="text-[11px] text-muted-foreground">Toca para reintentar</p>
            </div>
          ) : (
            <div className="flex flex-col items-center gap-1.5">
              <Upload className="w-6 h-6 text-muted-foreground" />
              <p className="text-sm font-semibold">{esPdf ? 'Subir el PDF del presupuesto' : 'Subir el Excel del presupuesto'}</p>
              <p className="text-[11px] text-muted-foreground">
                {esPdf ? 'Partidas enviadas por el cliente o por otro técnico' : 'Libro de presupuesto por capítulos'}
              </p>
            </div>
          )}
        </div>
      )}

      {analisis && (
        <div className="space-y-3">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div className="min-w-0">
              <p className="truncate text-sm font-semibold">{analisis.archivo_nombre}</p>
              <p className="text-[11px] text-muted-foreground">
                {analisis.resumen}
                {analisis.confianza ? ` · confianza ${Math.round(analisis.confianza * 100)}%` : ''}
              </p>
            </div>
            <div className="flex gap-1.5">
              <Button size="sm" variant="outline" className="h-7 gap-1 text-xs" onClick={() => { setAnalisis(null); setError(''); }}>
                <RotateCcw className="w-3 h-3" /> Otro documento
              </Button>
            </div>
          </div>

          {analisis.hojas?.length > 0 && (
            <div className="flex flex-wrap gap-1.5">
              {analisis.hojas.map((h) => (
                <Badge key={h.nombre} variant={h.usada ? 'secondary' : 'outline'} className="text-[10px]">
                  {h.nombre} · {h.filas} filas{h.usada ? '' : ' (sin partidas nuevas)'}
                </Badge>
              ))}
            </div>
          )}

          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            {[
              ['Partidas', totales.partidas],
              ['Con precio', totales.con_precio],
              ['Sin precio', totales.sin_precio],
              ['Importe leído', eur(totales.importe_conocido)],
            ].map(([etiqueta, valor]) => (
              <div key={etiqueta} className="rounded-lg border px-2 py-1.5">
                <p className="text-[10px] uppercase tracking-wide text-muted-foreground">{etiqueta}</p>
                <p className="text-sm font-semibold">{valor ?? '—'}</p>
              </div>
            ))}
          </div>

          {analisis.datos_no_disponibles?.length > 0 && (
            <div className="rounded-lg border border-amber-200 bg-amber-50 px-2.5 py-2 text-[11px] text-amber-800">
              {analisis.datos_no_disponibles.map((d, i) => <p key={i}>· {d}</p>)}
            </div>
          )}

          <LineasExtraidasTabla lineas={analisis.lineas} />

          <div>
            <p className="mb-1.5 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
              Hallazgos ({analisis.hallazgos?.length || 0})
            </p>
            <HallazgosLista analisis={analisis} onActualizar={setAnalisis} />
          </div>

          <div className="flex flex-wrap items-center gap-2 border-t pt-3">
            <Button
              variant="outline"
              className="gap-2"
              onClick={guardarPatrones}
              disabled={guardandoPatrones || (analisis.patrones_guardados || 0) > 0}
            >
              {guardandoPatrones ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
              {(analisis.patrones_guardados || 0) > 0
                ? `${analisis.patrones_guardados} partidas guardadas como patrón`
                : 'Guardar las partidas como patrones'}
            </Button>
            <p className="text-[11px] text-muted-foreground">
              Quedan como sugerencias pendientes de revisar. No modifican ningún presupuesto.
            </p>
          </div>
        </div>
      )}
    </div>
  );
}