import { Badge } from '@/components/ui/badge';
import { cn } from '@/lib/utils';
import { eur, num } from './constantes';

/**
 * Tabla de líneas leídas de un documento. Lo que no consta se muestra como
 * «sin dato»: nunca se rellena con cero.
 */
export default function LineasExtraidasTabla({ lineas = [] }) {
  if (!lineas.length) return null;

  return (
    <div className="overflow-x-auto rounded-xl border">
      <table className="w-full min-w-[620px] text-xs">
        <thead className="bg-muted/50 text-[11px] uppercase tracking-wide text-muted-foreground">
          <tr>
            <th className="px-2 py-1.5 text-left font-medium">Código</th>
            <th className="px-2 py-1.5 text-left font-medium">Descripción</th>
            <th className="px-2 py-1.5 text-right font-medium">Cant.</th>
            <th className="px-2 py-1.5 text-left font-medium">Ud</th>
            <th className="px-2 py-1.5 text-right font-medium">Precio</th>
            <th className="px-2 py-1.5 text-right font-medium">Importe</th>
          </tr>
        </thead>
        <tbody className="divide-y">
          {lineas.map((l, i) => {
            if (l.tipo_fila === 'capitulo' || l.tipo_fila === 'subcapitulo') {
              return (
                <tr key={`e${i}`} className="bg-muted/40">
                  <td colSpan={6} className={cn('px-2 py-1.5 font-semibold', l.tipo_fila === 'subcapitulo' && 'pl-5 font-medium text-muted-foreground')}>
                    {l.descripcion}
                  </td>
                </tr>
              );
            }

            const desviacion = l.patron?.desviacion_pct;
            const desviado = desviacion !== null && desviacion !== undefined && Math.abs(desviacion) >= 30;

            return (
              <tr key={i} className="align-top">
                <td className="whitespace-nowrap px-2 py-1.5 font-mono text-[11px] text-muted-foreground">{l.codigo || '—'}</td>
                <td className="px-2 py-1.5">
                  <p className="leading-snug">{l.descripcion}</p>
                  {l.observaciones && (
                    <p className="mt-0.5 text-[11px] text-amber-700">⚠ {l.observaciones}</p>
                  )}
                  {desviado && (
                    <p className="mt-0.5 text-[11px] text-amber-700">
                      Precio {desviacion > 0 ? '+' : ''}{desviacion}% frente a la media aprendida ({eur(l.patron.precio_medio)})
                    </p>
                  )}
                </td>
                <td className={cn('whitespace-nowrap px-2 py-1.5 text-right', l.cantidad === null && 'text-amber-600')}>
                  {l.cantidad === null ? 'sin dato' : num(l.cantidad)}
                </td>
                <td className="px-2 py-1.5">
                  <Badge variant="outline" className="font-mono text-[10px]">{l.unidad}</Badge>
                </td>
                <td className={cn('whitespace-nowrap px-2 py-1.5 text-right', l.precio_unitario === null && 'text-amber-600')}>
                  {l.precio_unitario === null ? 'sin precio' : eur(l.precio_unitario)}
                </td>
                <td className="whitespace-nowrap px-2 py-1.5 text-right">
                  {l.importe !== null
                    ? eur(l.importe)
                    : l.cantidad !== null && l.precio_unitario !== null
                      ? <span className="text-muted-foreground">{eur(l.cantidad * l.precio_unitario)}*</span>
                      : <span className="text-amber-600">—</span>}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
      <p className="border-t bg-muted/20 px-2 py-1 text-[10px] text-muted-foreground">
        * Calculado con la cantidad y el precio del documento; no figura impreso.
      </p>
    </div>
  );
}