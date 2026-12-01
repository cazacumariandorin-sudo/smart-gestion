import React from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Building2, LayoutDashboard, ArrowLeftRight } from 'lucide-react';
import { useEmpresaActiva } from '@/lib/EmpresaActivaContext';

/**
 * Franja superior con la empresa abierta. Un acceso normal queda fijado a la suya.
 * El propietario global ve aquí la empresa que ha abierto y puede volver a su
 * consola de administración o cambiar de empresa sin salir de la vista.
 * Sin empresa abierta no se muestra: el propietario elige empresa en su consola.
 */
export default function EmpresaActivaBar() {
  const { empresa, empresas, esPropietario, puedeCambiar, cambiarEmpresa, irAConsola } = useEmpresaActiva();
  const navigate = useNavigate();

  if (!empresa) return null;

  const cambiar = (id) => {
    if (!id) return;
    cambiarEmpresa(id);
    navigate('/');
  };

  return (
    <div className="flex items-center gap-2 px-3 py-1.5 border-b bg-primary/5 text-xs">
      <Building2 className="h-3.5 w-3.5 text-primary shrink-0" aria-hidden="true" />
      <span className="font-medium truncate">{empresa.nombre}</span>
      {esPropietario ? (
        <span className="hidden sm:inline text-muted-foreground">· vista de propietario</span>
      ) : (
        <span className="hidden sm:inline text-muted-foreground">· datos aislados</span>
      )}

      <div className="ml-auto flex items-center gap-2 shrink-0">
        {puedeCambiar && (
          <label className="hidden sm:inline-flex items-center gap-1 text-muted-foreground">
            <ArrowLeftRight className="h-3 w-3" aria-hidden="true" />
            <select
              value={empresa.id}
              onChange={(e) => cambiar(e.target.value)}
              aria-label="Cambiar de empresa"
              className="h-7 max-w-[170px] rounded border bg-background px-1 text-xs"
            >
              {empresas.map((e) => <option key={e.id} value={e.id}>{e.nombre}</option>)}
            </select>
          </label>
        )}
        {esPropietario && (
          <Link
            to="/consola"
            onClick={irAConsola}
            className="inline-flex items-center gap-1 rounded border bg-background px-2 h-7 font-medium hover:bg-accent"
          >
            <LayoutDashboard className="h-3 w-3" aria-hidden="true" /> Consola
          </Link>
        )}
      </div>
    </div>
  );
}