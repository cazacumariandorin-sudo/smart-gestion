import React, { useRef, useState } from 'react';
import { base44 } from '@/api/base44Client';
import { Button } from '@/components/ui/button';
import { Upload, Loader2, Lock } from 'lucide-react';
import { toast } from 'sonner';
import { useEmpresaActiva } from '@/lib/EmpresaActivaContext';

const ACEPTADOS = '.csv,.xlsx,.xls,.pdf';

/**
 * Carga de un extracto bancario. El archivo se guarda en almacenamiento privado
 * (stored privately) y se analiza en el momento.
 */
export default function SubirExtracto({ ambito = 'empresa', onSubido }) {
  const { empresa } = useEmpresaActiva();
  const inputRef = useRef(null);
  const [subiendo, setSubiendo] = useState(false);
  const [paso, setPaso] = useState('');

  const subir = async (evento) => {
    const file = evento.target.files?.[0];
    evento.target.value = '';
    if (!file) return;

    setSubiendo(true);
    try {
      setPaso('Subiendo el extracto…');
      const { file_uri } = await base44.integrations.Core.UploadPrivateFile({ file });

      setPaso('Leyendo los movimientos y buscando coincidencias…');
      const me = await base44.auth.me().catch(() => null);
      const creado = await base44.entities.ExtractoBancario.create({
        ambito,
        archivo_url: file_uri,
        archivo_nombre: file.name,
        formato: (file.name.split('.').pop() || '').toLowerCase(),
        estado: 'analizando',
        empresa_id: empresa?.id || me?.data?.empresa_id || '',
        empresa_nombre: empresa?.nombre || me?.data?.empresa_nombre || '',
        user_email: ambito === 'tecnico' ? (me?.email || '') : '',
        titular_nombre: ambito === 'tecnico' ? (me?.full_name || '') : '',
        subido_por: me?.email || '',
        subido_en: new Date().toISOString(),
      });

      await base44.functions.invoke('analizarExtractoBancario', { extracto_id: creado.id });
      toast.success('Extracto analizado', { description: 'Revisa las coincidencias propuestas.' });
      onSubido?.(creado);
    } catch (err) {
      toast.error(err?.response?.data?.error || err.message || 'No se pudo analizar el extracto');
    } finally {
      setSubiendo(false);
      setPaso('');
    }
  };

  return (
    <div className="rounded-xl border border-border bg-card p-4 space-y-3">
      <div className="flex items-start gap-2">
        <div className="p-1.5 rounded-lg bg-sky-50 dark:bg-sky-950/30 border border-sky-200 dark:border-sky-800">
          <Upload className="w-4 h-4 text-sky-600" />
        </div>
        <div className="min-w-0 flex-1">
          <h3 className="text-sm font-semibold">Cargar extracto bancario</h3>
          <p className="text-xs text-muted-foreground">
            {ambito === 'tecnico'
              ? 'Extracto privado: se usa solo para localizar tus pagos pendientes de recuperar.'
              : 'CSV, Excel o PDF descargado del banco. Se leen los movimientos y se proponen nóminas, facturas y tickets.'}
          </p>
        </div>
      </div>

      <div className="flex items-center gap-2 flex-wrap">
        <input
          ref={inputRef}
          type="file"
          accept={ACEPTADOS}
          className="hidden"
          onChange={subir}
        />
        <Button size="sm" onClick={() => inputRef.current?.click()} disabled={subiendo} className="gap-1.5">
          {subiendo ? <Loader2 className="w-4 h-4 animate-spin" /> : <Upload className="w-4 h-4" />}
          {subiendo ? 'Analizando…' : 'Seleccionar extracto'}
        </Button>
        <span className="text-[11px] text-muted-foreground inline-flex items-center gap-1">
          <Lock className="w-3 h-3" /> El archivo se guarda en almacenamiento privado
        </span>
      </div>

      {paso && <p className="text-[11px] text-muted-foreground">{paso}</p>}
    </div>
  );
}