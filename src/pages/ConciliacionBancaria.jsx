import React, { useState } from 'react';
import PageHeader from '@/components/layout/PageHeader';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { useAuth } from '@/lib/AuthContext';
import ExtractosEmpresa from '@/components/banco/ExtractosEmpresa';
import PagosPrivadosTecnico from '@/components/banco/PagosPrivadosTecnico';

const ROLES_EMPRESA = ['admin', 'propietario', 'gerencia', 'administracion', 'contabilidad', 'director_comercial'];

/**
 * Conciliación bancaria: extractos de la empresa (nóminas, facturas y tickets)
 * y, en pestaña aparte, el flujo privado del trabajador para recuperar pagos.
 */
export default function ConciliacionBancaria() {
  const { user } = useAuth();
  const puedeEmpresa = !!user && (ROLES_EMPRESA.includes(user.role) || user.es_propietario_global);
  const [tab, setTab] = useState(puedeEmpresa ? 'empresa' : 'privado');

  return (
    <div>
      <PageHeader
        title="Conciliación bancaria"
        subtitle="Extractos, nóminas, facturas, tickets y pagos a recuperar"
        backTo="/"
      />

      <div className="max-w-3xl mx-auto lg:max-w-5xl px-3 py-4">
        <Tabs value={tab} onValueChange={setTab}>
          <TabsList className={`grid w-full ${puedeEmpresa ? 'grid-cols-2' : 'grid-cols-1'} mb-4`}>
            {puedeEmpresa && <TabsTrigger value="empresa">Extractos de empresa</TabsTrigger>}
            <TabsTrigger value="privado">Mis pagos</TabsTrigger>
          </TabsList>

          {puedeEmpresa && (
            <TabsContent value="empresa">
              <ExtractosEmpresa />
            </TabsContent>
          )}
          <TabsContent value="privado">
            <PagosPrivadosTecnico />
          </TabsContent>
        </Tabs>
      </div>
    </div>
  );
}