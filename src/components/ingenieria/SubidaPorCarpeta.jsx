import React, { useEffect, useRef, useState } from 'react';
import { base44 } from '@/api/base44Client';
import { useAuth } from '@/lib/AuthContext';
import { FolderUp, Loader2, AlertCircle, CheckCircle2, X, Sparkles } from 'lucide-react';
import { clasificarArchivo, carpetaDeArchivo, resumenTiposArchivos, TIPO_LABEL } from '@/lib/ingenieriaFilename';

const MAX_VISIBLES = 30;

/**
 * Subida de una carpeta completa. Cada archivo se guarda con su nombre original
 * y su categoría se deduce del propio nombre (sin clasificación manual).
 */
export default function SubidaPorCarpeta({ obraId, onSubido }) {
  const { user } = useAuth();
  const inputRef = useRef(null);
  const [items, setItems] = useState([]);
  const [omitidos, setOmitidos] = useState(0);
  const [estado, setEstado] = useState('idle'); // idle | subiendo | ok | error
  const [res, setRes] = useState(null);
  const [error, setError] = useState('');

  useEffect(() => {
    if (inputRef.current) {
      inputRef.current.setAttribute('webkitdirectory', '');
      inputRef.current.setAttribute('directory', '');
    }
  }, []);

  const onCarpeta = (e) => {
    const files = Array.from(e.target.files || []);
    // El pipeline de OCR trabaja con PDF e imágenes: el resto se avisa y no se sube.
    const validos = files.filter(f => f.type === 'application/pdf' || f.type.startsWith('image/') || /\.(pdf|jpe?g|png|webp|tiff?)$/i.test(f.name));
    setOmitidos(files.length - validos.length);
    setItems(validos.map(f => {
      const cls = clasificarArchivo(f.name);
      return { file: f, tipo: cls.tipo, detectado: cls.detectado, revision: cls.revision, carpeta: carpetaDeArchivo(f) };
    }));
    setRes(null); setError(''); setEstado('idle');
  };

  const limpiar = () => { setItems([]); setOmitidos(0); setRes(null); setError(''); setEstado('idle'); if (inputRef.current) inputRef.current.value = ''; };

  const subir = async () => {
    if (!obraId || items.length === 0) return;
    setEstado('subiendo'); setError(''); setRes(null);
    let ok = 0, err = 0;
    for (const it of items) {
      try {
        const up = await base44.integrations.Core.UploadPublicFile({ file: it.file });
        await base44.entities.MaterialDocumentoOrigen.create({
          tipo: it.tipo,
          proyecto_ingenieria_id: obraId,
          obra_id: obraId,
          revision: it.revision || '',
          nombre_archivo: it.file.name,
          carpeta_origen: it.carpeta || '',
          fecha_documento: new Date().toISOString().slice(0, 10),
          estado: 'pendiente_revision',
          archivo_url_mejorado: up.file_url,
          ingeniero_subido_por: user?.email || '',
        });
        ok++;
      } catch (e) { err++; }
    }
    setRes({ ok, err, total: items.length });
    setEstado('ok');
    if (ok > 0) onSubido?.();
    if (err === 0) { setItems([]); if (inputRef.current) inputRef.current.value = ''; }
  };

  const resumen = resumenTiposArchivos(items.map(i => i.file));
  const sinClasificar = items.filter(i => !i.detectado).length;

  return (
    <div className="bg-card border border-border rounded-xl p-4 space-y-3">
      <div className="flex items-center gap-2 flex-wrap">
        <FolderUp className="w-4 h-4 text-teal-600" />
        <h3 className="font-semibold text-sm">Subida por carpeta</h3>
        <span className="inline-flex items-center gap-1 text-[11px] px-1.5 py-0.5 rounded border border-teal-200 bg-teal-50 text-teal-700">
          <Sparkles className="w-3 h-3" /> Clasificación automática por nombre
        </span>
        {items.length > 0 && (
          <button onClick={limpiar} disabled={estado === 'subiendo'} className="ml-auto inline-flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground disabled:opacity-50">
            <X className="w-3.5 h-3.5" /> Quitar selección
          </button>
        )}
      </div>

      <p className="text-xs text-muted-foreground">
        Elige una carpeta del equipo: se suben todos sus archivos, cada uno <strong>conserva su nombre original</strong> y su categoría se deduce del nombre. Los que no se reconocen quedan como «Sin clasificar», sin perder el archivo.
      </p>

      <input ref={inputRef} type="file" multiple accept="image/*,application/pdf" onChange={onCarpeta} className="hidden" />
      <button
        onClick={() => inputRef.current?.click()}
        disabled={estado === 'subiendo'}
        className="w-full inline-flex items-center justify-center gap-2 border-2 border-dashed border-border rounded-lg py-6 text-sm text-muted-foreground hover:border-teal-300 hover:text-teal-700 transition-colors disabled:opacity-50"
      >
        <FolderUp className="w-5 h-5" /> Seleccionar carpeta
      </button>

      {items.length > 0 && (
        <div className="space-y-2">
          <div className="flex items-center gap-1.5 flex-wrap">
            <span className="text-xs text-muted-foreground">{items.length} archivo(s):</span>
            {resumen.map(([t, n]) => (
              <span key={t} className="text-[11px] px-1.5 py-0.5 rounded border border-teal-200 bg-teal-50 text-teal-700">{TIPO_LABEL[t] || t}: {n}</span>
            ))}
          </div>
          {sinClasificar > 0 && (
            <p className="text-[11px] text-amber-700">
              {sinClasificar} archivo(s) sin categoría reconocible en el nombre: se archivan como «Sin clasificar» y se procesan con extracción genérica.
            </p>
          )}
          {omitidos > 0 && (
            <p className="text-[11px] text-muted-foreground">{omitidos} archivo(s) omitido(s): solo se admiten PDF e imágenes.</p>
          )}
          <div className="rounded-lg border border-border divide-y divide-border max-h-56 overflow-y-auto">
            {items.slice(0, MAX_VISIBLES).map((it, i) => (
              <div key={i} className="px-2.5 py-1.5 flex items-center gap-2 text-xs">
                <span className="flex-1 min-w-0 truncate" title={it.carpeta ? `${it.carpeta}/${it.file.name}` : it.file.name}>
                  {it.file.name}
                  {it.carpeta && <span className="text-muted-foreground"> · {it.carpeta}</span>}
                </span>
                <span className={`shrink-0 px-1.5 py-0.5 rounded border ${it.detectado ? 'border-teal-200 bg-teal-50 text-teal-700' : 'border-slate-200 bg-slate-50 text-slate-600'}`}>
                  {TIPO_LABEL[it.tipo] || it.tipo}
                </span>
              </div>
            ))}
            {items.length > MAX_VISIBLES && (
              <div className="px-2.5 py-1.5 text-xs text-muted-foreground">… y {items.length - MAX_VISIBLES} archivo(s) más</div>
            )}
          </div>
        </div>
      )}

      <div className="flex items-center gap-2 flex-wrap">
        <button
          onClick={subir}
          disabled={!obraId || items.length === 0 || estado === 'subiendo'}
          className="inline-flex items-center gap-1.5 bg-primary text-primary-foreground px-3 py-2 rounded-lg text-sm font-medium disabled:opacity-50"
        >
          {estado === 'subiendo' ? <Loader2 className="w-4 h-4 animate-spin" /> : <FolderUp className="w-4 h-4" />}
          {estado === 'subiendo' ? 'Subiendo carpeta…' : `Subir ${items.length || ''} archivo(s)`}
        </button>
        {!obraId && <span className="text-xs text-amber-700">Selecciona antes el proyecto.</span>}
      </div>

      {res && (
        <div className={`text-xs flex items-start gap-1.5 ${res.err > 0 ? 'text-amber-700' : 'text-emerald-700'}`}>
          {res.err > 0 ? <AlertCircle className="w-3.5 h-3.5 shrink-0 mt-0.5" /> : <CheckCircle2 className="w-3.5 h-3.5 shrink-0 mt-0.5" />}
          <span>
            {res.ok} de {res.total} archivo(s) guardado(s) con su nombre original{res.err > 0 ? ` · ${res.err} con error` : ''}. Procesamiento automático en marcha.
          </span>
        </div>
      )}
      {error && <div className="text-xs text-red-700 flex items-center gap-1"><AlertCircle className="w-3.5 h-3.5" />{error}</div>}
    </div>
  );
}