  const { data: conversations = [] } = useQuery({
    queryKey: ['chat-conversations'],
    queryFn: () => base44.entities.ChatConversacion.list('-updated_date', 50),
    refetchInterval: 60_000,
  });

  const { data: messages = [] } = useQuery({
    queryKey: ['chat-messages', selectedConvId],
    queryFn: () => selectedConvId
      ? base44.entities.ChatMensaje.filter({ conversacion_id: selectedConvId }, 'fecha_envio', 100)
      : [],
    enabled: !!selectedConvId,
    refetchInterval: 30_000,
  });
