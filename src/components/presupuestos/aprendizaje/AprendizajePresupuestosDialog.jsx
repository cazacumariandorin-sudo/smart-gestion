import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { X, Brain, FileText, FileSpreadsheet, BookOpen } from 'lucide-react';
import HistoricosPanel from './HistoricosPanel';
import AnalisisDocumentoPanel from './AnalisisDocumentoPanel';

/**
 * Aprendizaje de presupuestos: diagnóstico del histórico y análisis de
 * documentos por formato (PDF y Excel por separado).
 */
export default function AprendizajePresupuestosDialog({ open, onClose }) {
  const [tab, setTab] = useState('historico');

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-black/50 p-2 sm:p-4">
      <Card className="my-3 w-full max-w-4xl">
        <CardHeader className="flex flex-row items-start justify-between space-y-0 pb-3">
          <div>
            <CardTitle className="flex items-center gap-2 text-base">
              <Brain className="h-4 w-4" /> Aprendizaje de presupuestos
            </CardTitle>
            <p className="mt-0.5 text-xs text-muted-foreground">
              Qué se presupuesta y qué hay que revisar en cada documento
            </p>
          </div>
          <Button variant="ghost" size="icon" onClick={onClose}><X className="h-4 w-4" /></Button>
        </CardHeader>

        <CardContent>
          <Tabs value={tab} onValueChange={setTab}>
            <TabsList className="mb-3 grid w-full grid-cols-3">
              <TabsTrigger value="historico" className="gap-1.5 text-xs">
                <BookOpen className="h-3.5 w-3.5" /> Histórico
              </TabsTrigger>
              <TabsTrigger value="pdf" className="gap-1.5 text-xs">
                <FileText className="h-3.5 w-3.5" /> PDF
              </TabsTrigger>
              <TabsTrigger value="excel" className="gap-1.5 text-xs">
                <FileSpreadsheet className="h-3.5 w-3.5" /> Excel
              </TabsTrigger>
            </TabsList>

            <TabsContent value="historico" className="mt-0">
              <HistoricosPanel />
            </TabsContent>
            <TabsContent value="pdf" className="mt-0">
              <AnalisisDocumentoPanel tipo="pdf" />
            </TabsContent>
            <TabsContent value="excel" className="mt-0">
              <AnalisisDocumentoPanel tipo="excel" />
            </TabsContent>
          </Tabs>
        </CardContent>
      </Card>
    </div>
  );
}