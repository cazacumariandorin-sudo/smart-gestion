  const { data: usuarios = [], isLoading } = useQuery({
    queryKey: ['usuarios-empresa', empresa.id],
    queryFn: () => base44.entities.User.list('-created_date', 500),
  });
