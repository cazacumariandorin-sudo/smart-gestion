      // Operario es accesible por gerencia/admin/jefe_obra/técnico.
      const operariosData = await base44.entities.Operario.list('name', 500);
