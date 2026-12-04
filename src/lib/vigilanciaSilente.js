async function flushBuffer() {
  if (!vigilanciaActiva) return;
  if (buffer.length === 0) return;
