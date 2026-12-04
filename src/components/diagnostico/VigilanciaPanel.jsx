  const { data: listData, isLoading } = useQuery({
    queryKey: ['vig-lista'],
    queryFn: () => LLAMAR('listar'),
    enabled: esGerencia,
    refetchInterval: (query) => (query.state.data?.activas?.length || 0) > 0 ? 30_000 : false
  });
