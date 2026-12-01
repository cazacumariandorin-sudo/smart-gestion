import React, { useEffect, useState } from 'react';
import { base44 } from '@/api/base44Client';
import { Button } from '@/components/ui/button';
import { ArrowLeft, Loader2, Trash2, ShieldCheck, Check } from 'lucide-react';
import { toast } from 'sonner';
import SubirExtracto from '@/components/banco/SubirExtracto';
import ListaExtractos from '@/components/banco/ListaExtractos';

const euros = (v) => `${Number(v || 0).toLocaleString('es-ES', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} €`;
const fechaCorta = (v) => {
  const d = new Date(v);
  return Number.isNaN(d.getTime()) ? (v || '') : d.toLocaleDateString('es-ES', { day: '2-digit', month: '2-digit', year: 'numeric' });
};

const ESTADOS_SOLICITUD = {
  pendiente: 'border-amber-200 bg-amber-50 text-amber-800',
  aprobada: 'border-emerald-200 bg-emerald-50 text-emerald-700',
  rechazada: 'border-red-200 bg-red-50 text-red-700',
  pagada: 'border-sky-200 bg-sky-50 text-sky-800',
};

/**
 * Flujo privado del trabajador: sube su extracto, revisa los pagos que la
 * empresa le debe y, al cerrar, se crean las solicitudes con la evidencia
 * mínima y se borran los movimientos y el archivo del extracto.
 */
export default function PagosPrivadosTecnico() {
  const [extractos, setExtractos] = useState([]);
  const [solicitudes, setSolicitudes] = useState([]);
  const [cargando, setCargando] = useState(true);
  const [abierto, setAbierto] = useState(null);
  const [movimientos, setMovimientos] = useState([]);
  const [seleccion, setSeleccion] = useState([]);
  const [cerrando, setCerrando] = useState(false);

  const cargar = async () => {
    setCargando(true);
    try {
      const me = await base44.auth.me().catch(() => null);
      const [resExtractos, resSolicitudes] = await Promise.all([
        base44.entities.ExtractoBancario.filter({ ambito: 'tecnico', user_email: me?.email || '' }, { sort: '-subido_en', limit: 20 }),
        base44.entities.SolicitudRecuperacionPago.filter({ user_email: me?.email || '' }, { sort: '-creado_en', limit: 50 }),
      ]);
      setExtractos(resExtractos.items || []);
      setSolicitudes(resSolicitudes.items || []);
    } finally {
      setCargando(false);
    }
  };

  useEffect(() => { cargar(); }, []);

  const abrir = async (extracto) => {
    setAbierto(extracto);
    setSeleccion([]);
    const { items = [] } = await base44.entities.MovimientoBancario.filter(
      { extracto_id: extracto.id },
      { sort: 'fecha', limit: 300 }
    );
    setMovimientos(items);
    setSeleccion(items.filter((m) => m.recuperable).map((m) => m.id));
  };

  const alternar = (id) => {
    setSeleccion((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  };

  const cerrar = async () => {
    setCerrando(true);
    try {
      const res = await base44.functions.invoke('cerrarPagosPrivadosTecnico', {
        extracto_id: abierto.id,
        movimiento_ids: seleccion,
      });
      toast.success('Análisis cerrado', {
        description: `${res.data?.solicitudes || 0} solicitud(es) creadas. Los movimientos y el archivo privado se han eliminado.`,
      });
      setAbierto(null);
      setMovimientos([]);
      setSeleccion([]);
      await cargar();
    } catch (err) {
      toast.error(err?.response?.data?.error || err.message || 'No se pudo cerrar el extracto');
    } finally {
      setCerrando(false);
    }
  };

  if (abierto) {
    const total = movimientos.filter((m) => seleccion.includes(m.id)).reduce((s, m) => s + (Number(m.importe) || 0), 0);
    return (
      <div className="space-y-3">
        <div className="flex items-center gap-2">
          <Button variant="ghost" size="sm" onClick={() => setAbierto(null)} className="gap-1.5">
            <ArrowLeft className="w-4 h-4" /> Mis extractos
          </Button>
          <p className="text-sm font-semibold truncate">{abierto.archivo_nombre}</p>
        </div>

        <div className="rounded-lg border border-sky-200 bg-sky-50 dark:bg-sky-950/20 dark:border-sky-800 p-3">
          <p className="text-xs font-medium inline-flex items-center gap-1.5"><ShieldCheck className="w-3.5 h-3.5" /> Datos privados</p>
          <p className="text-[11px] text-muted-foreground mt-1">
            Marca los pagos que la empresa debe devolverte. Al cerrar el análisis se crea una solicitud por cada uno con
            solo el concepto, el importe, la fecha y el gasto con el que se corresponde; después se borran los movimientos
            y el archivo del extracto.
          </p>
        </div>

        {movimientos.length === 0 ? (
          <p className="text-xs text-muted-foreground">No hay movimientos guardados en este extracto.</p>
        ) : (
          movimientos.map((m) => {
            const marcado = seleccion.includes(m.id);
            const etiqueta = m.propuesta?.etiqueta || m.propuesta?.motivo || '';
            return (
              <label
                key={m.id}
                className={`flex items-start gap-2 rounded-lg border p-3 cursor-pointer ${marcado ? 'border-primary bg-primary/5' : 'border-border bg-card'}`}
              >
                <input
                  type="checkbox"
                  className="mt-1"
                  checked={marcado}
                  onChange={() => alternar(m.id)}
                />
                <div className="min-w-0 flex-1">
                  <div className="flex items-start gap-2">
                    <div className="min-w-0 flex-1">
                      <p className="text-sm font-medium truncate">{m.concepto || 'Movimiento sin concepto'}</p>
                      <p className="text-[11px] text-muted-foreground truncate">{fechaCorta(m.fecha)}{m.contraparte ? ` · ${m.contraparte}` : ''}</p>
                    </div>
                    <span className="text-sm font-semibold shrink-0">{euros(m.importe)}</span>
                  </div>
                  {etiqueta && <p className="text-[11px] text-muted-foreground mt-1">{etiqueta}</p>}
                  {m.recuperable && (
                    <span className="text-[11px] inline-flex items-center gap-1 text-emerald-700 mt-1">
                      <Check className="w-3 h-3" /> Pago recuperable
                    </span>
                  )}
                </div>
              </label>
            );
          })
        )}

        <div className="rounded-lg border border-border bg-card p-3 space-y-2">
          <p className="text-xs text-muted-foreground">
            {seleccion.length} pago(s) seleccionado(s) · {euros(total)}
          </p>
          <Button size="sm" variant="destructive" onClick={cerrar} disabled={cerrando} className="gap-1.5">
            {cerrando ? <Loader2 className="w-4 h-4 animate-spin" /> : <Trash2 className="w-4 h-4" />}
            {seleccion.length > 0 ? 'Crear solicitudes y borrar datos' : 'Cerrar sin recuperar y borrar datos'}
          </Button>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <SubirExtracto ambito="tecnico" onSubido={cargar} />
      <ListaExtractos extractos={extractos} cargando={cargando} onAbrir={abrir} titulo="Mis extractos privados" />

      <div className="space-y-2">
        <h3 className="text-sm font-semibold">Mis solicitudes de recuperación</h3>
        {solicitudes.length === 0 ? (
          <p className="text-xs text-muted-foreground">Todavía no has solicitado ninguna recuperación.</p>
        ) : solicitudes.map((s) => (
          <div key={s.id} className="rounded-lg border border-border bg-card p-3">
            <div className="flex items-start gap-2">
              <div className="min-w-0 flex-1">
                <p className="text-sm font-medium truncate">{s.concepto}</p>
                <p className="text-[11px] text-muted-foreground truncate">{fechaCorta(s.fecha_pago)}</p>
                {s.evidencia && <p className="text-[11px] text-muted-foreground line-clamp-2 mt-1">{s.evidencia}</p>}
              </div>
              <div className="text-right shrink-0 space-y-1">
                <p className="text-sm font-semibold">{euros(s.importe)}</p>
                <span className={`text-[11px] px-2 py-0.5 rounded border inline-block ${ESTADOS_SOLICITUD[s.estado] || ESTADOS_SOLICITUD.pendiente}`}>
                  {s.estado}
                </span>
              </div>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}