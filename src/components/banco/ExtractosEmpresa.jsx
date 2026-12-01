import React, { useEffect, useState } from 'react';
import { base44 } from '@/api/base44Client';
import SubirExtracto from '@/components/banco/SubirExtracto';
import ListaExtractos from '@/components/banco/ListaExtractos';
import RevisionMovimientos from '@/components/banco/RevisionMovimientos';

/** Extractos de la empresa: carga, análisis y revisión de coincidencias. */
export default function ExtractosEmpresa() {
  const [extractos, setExtractos] = useState([]);
  const [cargando, setCargando] = useState(true);
  const [abierto, setAbierto] = useState(null);

  const cargar = async () => {
    setCargando(true);
    try {
      const { items = [] } = await base44.entities.ExtractoBancario.filter(
        { ambito: 'empresa' },
        { sort: '-subido_en', limit: 30 }
      );
      setExtractos(items);
    } finally {
      setCargando(false);
    }
  };

  useEffect(() => { cargar(); }, []);

  if (abierto) {
    return (
      <RevisionMovimientos
        extracto={abierto}
        onVolver={() => { setAbierto(null); cargar(); }}
        onCambio={cargar}
      />
    );
  }

  return (
    <div className="space-y-4">
      <SubirExtracto ambito="empresa" onSubido={cargar} />
      <ListaExtractos extractos={extractos} cargando={cargando} onAbrir={setAbierto} />
    </div>
  );
}