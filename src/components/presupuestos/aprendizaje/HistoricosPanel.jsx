import { useMemo, useState } from 'react';
import { useQuery, useMutation } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Loader2, Brain, AlertTriangle } from 'lucide-react';
import { toast } from 'sonner';
import PatronesLista from './PatronesLista';

/**
 * Diagnóstico del histórico: aprende patrones de los presupuestos guardados.
 * Solo lectura de presupuestos; escribe únicamente la tabla de patrones.
 */
export default function HistoricosPanel() {
  const [resultado, setResultado] = useState(null);
  const [filtro, setFiltro] = useState('pendiente');

  const { data: patrones = [], isLoading, refetch } = useQuery({
    queryKey: ['patrones_presupuesto'],
    queryFn: () => base44.entities.PatronPresupuesto.list('-veces_aparece', 500),
  });

  const aprender = useMutation({
    mutationFn: async () => {
      const r = await base44.functions.invoke('aprenderPatronesPresupuesto', { limite: 300 });
      return r.data;
    },
    onSuccess: (datos) => {
      setResultado(datos);
      refetch();
      toast.success(`${datos.patrones} patrones revisados sobre ${datos.presupuestos} presupuestos`);
    },
    onError: (err) => toast.error('No se pudo analizar el histórico: ' + (err?.response?.data?.error || err?.message)),
  });

  const revisar = async (patron, estado) => {
    await base44.entities.PatronPresupuesto.update(patron.id, {
      estado_revision: estado,
      activo: estado !== 'descartado',
      revisado_en: new Date().toISOString(),
    });
    refetch();
  };

  const visibles = useMemo(() => {
    if (filtro === 'todos') return patrones;
    return patrones.filter((p) => (p.estado_revision || 'pendiente') === filtro);
  }, [patrones, filtro]);

  const pendientes = patrones.filter((p) => (p.estado_revision || 'pendiente') === 'pendiente').length;
  const confirmados = patrones.filter((p) => p.estado_revision === 'confirmado').length;
  const conPrecio = patrones.filter((p) => (p.precio_muestra || 0) > 0);

  return (
    <div className="space-y-4">
      <div className="rounded-xl border bg-muted/20 p-3">
        <p className="text-sm">
          Se leen los presupuestos guardados y se agrupan sus partidas por descripción y unidad para aprender
          qué se presupuesta, con qué frecuencia y a qué precio.
        </p>
        <p className="mt-1 text-[11px] text-muted-foreground">
          El histórico no guarda capítulo ni código por línea: el patrón aprende descripción, unidad, frecuencia y precios.
          Ningún patrón cambia un presupuesto; son sugerencias que se confirman o se descartan.
        </p>
        <Button className="mt-2 gap-2" onClick={() => aprender.mutate()} disabled={aprender.isPending}>
          {aprender.isPending ? <Loader2 className="w-4 h-4 animate-spin" /> : <Brain className="w-4 h-4" />}
          {aprender.isPending ? 'Analizando el histórico…' : 'Analizar el histórico'}
        </Button>
      </div>

      {resultado && (
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          {[
            ['Presupuestos', resultado.presupuestos],
            ['Líneas leídas', resultado.lineas],
            ['Patrones', resultado.patrones],
            ['Con precio', resultado.con_precio],
          ].map(([etiqueta, valor]) => (
            <div key={etiqueta} className="rounded-lg border px-2 py-1.5">
              <p className="text-[10px] uppercase tracking-wide text-muted-foreground">{etiqueta}</p>
              <p className="text-sm font-semibold">{valor}</p>
            </div>
          ))}
          {resultado.recortados > 0 && (
            <p className="col-span-full flex items-start gap-1.5 text-[11px] text-amber-700">
              <AlertTriangle className="w-3 h-3 shrink-0 mt-0.5" />
              Se han dejado fuera {resultado.recortados} patrones poco frecuentes para no llenar la lista de ruido.
            </p>
          )}
        </div>
      )}

      <div className="flex flex-wrap items-center gap-1.5">
        {[
          ['pendiente', `Pendientes (${pendientes})`],
          ['confirmado', `Confirmados (${confirmados})`],
          ['descartado', 'Descartados'],
          ['todos', `Todos (${patrones.length})`],
        ].map(([clave, etiqueta]) => (
          <Button
            key={clave}
            size="sm"
            variant={filtro === clave ? 'default' : 'outline'}
            className="h-7 text-xs"
            onClick={() => setFiltro(clave)}
          >
            {etiqueta}
          </Button>
        ))}
        {conPrecio.length > 0 && (
          <Badge variant="outline" className="ml-auto text-[10px]">
            Precio medio aprendido en {conPrecio.length} patrones
          </Badge>
        )}
      </div>

      {isLoading ? (
        <div className="flex justify-center py-8"><Loader2 className="w-5 h-5 animate-spin text-muted-foreground" /></div>
      ) : (
        <PatronesLista patrones={visibles} onRevisar={revisar} />
      )}

      {visibles.length > 0 && (
        <p className="text-[11px] text-muted-foreground">
          {visibles.length} patrones en esta vista · {visibles.filter((p) => (p.precio_muestra || 0) > 0).length} con precio aprendido
        </p>
      )}
    </div>
  );
}