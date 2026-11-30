export default function GrupoListadoHeader({ titulo, count, icon: Icon }) {
  return (
    <div className="flex items-center gap-2 mt-6 mb-3 first:mt-0">
      <span className="h-4 w-1 rounded-full bg-primary shrink-0" />
      {Icon && <Icon className="w-3.5 h-3.5 text-muted-foreground shrink-0" />}
      <h3 className="text-sm font-semibold truncate">{titulo}</h3>
      <span className="ml-auto shrink-0 text-xs font-medium text-muted-foreground tabular-nums">{count}</span>
    </div>
  );
}