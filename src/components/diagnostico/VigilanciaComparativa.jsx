import React, { useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import { base44 } from '@/api/base44Client';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { ArrowLeft, GitCompare, AlertTriangle } from 'lucide-react';
import VigilanciaComparativaLog from '@/components/diagnostico/VigilanciaComparativaLog';

const LLAMAR = (action, payload = {}) => base44.functions.invoke('gestionVigilanciaDiagnostico', { action, ...payload }).then(r => r?.data || r);

export default function VigilanciaComparativa({ vigAId, vigBId, vigCId, onBack, onSelectA, onSelectB, onSelectC, activas }) {
  const ids = [vigAId, vigBId, vigCId].filter(Boolean);
  const idsUnicos = [...new Set(ids)];
  const puedeComparar = idsUnicos.length >= 2;
  const { data, isError, error } = useQuery({
    queryKey: ['vig-comparar', idsUnicos.join('|')],
    queryFn: () => LLAMAR('comparar', { vigilancia_ids: idsUnicos }),
    enabled: puedeComparar,
    refetchInterval: puedeComparar ? 30_000 : false,
  });
  // Rest of existing component body retained by caller's source; this file is replaced below.
  const usuarios = data?.usuarios || [];
  const ev = (et) => data?.[`eventos_${et.toLowerCase()}`] || usuarios.find(u => u.etiqueta === et)?.eventos || [];
  const rs = (et) => data?.[`resumen_${et.toLowerCase()}`] || usuarios.find(u => u.etiqueta === et)?.resumen || {};
  const vg = (et) => data?.[`vig_${et.toLowerCase()}`] || usuarios.find(u => u.etiqueta === et)?.vig || null;
  const evA = ev('A'), evB = ev('B'), evC = ev('C');
  const resA = rs('A'), resB = rs('B'), resC = rs('C');
  const vigA = vg('A'), vigB = vg('B'), vigC = vg('C');
  const listaUsuarios = useMemo(() => {
    const arr = [];
    if (vigA) arr.push({ etiqueta: 'A', vig: vigA, resumen: resA, eventos: evA });
    if (vigB) arr.push({ etiqueta: 'B', vig: vigB, resumen: resB, eventos: evB });
    if (vigC) arr.push({ etiqueta: 'C', vig: vigC, resumen: resC, eventos: evC });
    return arr;
  }, [vigA, vigB, vigC, resA, resB, resC, evA, evB, evC]);
  const comparativaRutas = useMemo(() => {
    if (!puedeComparar) return [];
    const conjuntos = listaUsuarios.map(u => new Set((u.eventos || []).filter(e => e.tipo_evento === 'error' || e.tipo_evento === 'promise_rejection').map(e => e.ruta)));
    const todas = new Set(conjuntos.flatMap(s => [...s]));
    return Array.from(todas).map(ruta => { const row = { ruta }; listaUsuarios.forEach((u, i) => { row[`falla_${u.etiqueta}`] = conjuntos[i].has(ruta); }); return row; }).filter(r => r.ruta);
  }, [listaUsuarios, puedeComparar]);
  const rolesDistintos = data?.roles_distintos;
  return <div className="space-y-3">
    <div className="flex items-center gap-2"><Button size="sm" variant="ghost" onClick={onBack}><ArrowLeft className="w-3.5 h-3.5 mr-1" /> Volver</Button><div className="text-sm font-semibold flex items-center gap-1.5"><GitCompare className="w-4 h-4" /> Comparativa de usuarios (hasta 3, cualquier rol)</div></div>
    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2"><SelectorVig label="Usuario A" value={vigAId} onChange={onSelectA} activas={activas}/><SelectorVig label="Usuario B" value={vigBId} onChange={onSelectB} activas={activas} excludeId={vigAId}/><SelectorVig label="Usuario C (opcional)" value={vigCId} onChange={onSelectC} activas={activas} excludeIds={[vigAId, vigBId]}/></div>
    {!puedeComparar && <div className="text-xs text-muted-foreground text-center py-4">Selecciona al menos 2 vigilancias para comparar.</div>}
    {isError && <div className="flex items-center gap-2 text-xs text-amber-700 bg-amber-50 border border-amber-200 rounded-md p-2"><AlertTriangle className="w-3.5 h-3.5 shrink-0" /> {error?.message || 'No se pudo comparar'}</div>}
    {puedeComparar && listaUsuarios.length >= 2 && <><VigilanciaComparativaLog usuarios={listaUsuarios}/></>}
  </div>;
}

function SelectorVig({ label, value, onChange, activas, excludeId, excludeIds = [] }) {
  const excluidos = new Set([excludeId, ...excludeIds].filter(Boolean));
  const opts = activas.filter(v => !excluidos.has(v.id));
  return <div className="space-y-1"><div className="text-[10px] text-muted-foreground">{label}</div><select className="w-full h-9 rounded-md border border-input bg-transparent px-2 text-sm" value={value} onChange={e => onChange(e.target.value)}><option value="">—</option>{opts.map(v => <option key={v.id} value={v.id}>{v.user_full_name || v.user_email} ({v.user_role_snapshot || 'sin rol'})</option>)}</select></div>;
}
