  const { data: alertas = [], isLoading } = useQuery({
    queryKey: ['notificaciones_fichaje'],
    queryFn: () => base44.entities.NotificacionFichaje.list('-created_date', 50),
    enabled: isAdmin,
    refetchInterval: (query) => {
      const rows = query.state.data || [];
      const pendientes = rows.some(a => !a.resuelto && !a.visto);
      return pendientes ? 30_000 : false;
    },
  });
