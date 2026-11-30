import { useState } from 'react';
import { Check, ChevronsUpDown } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from '@/components/ui/command';
import { cn } from '@/lib/utils';

/**
 * Selector de cliente con búsqueda.
 * Con muchos clientes, una lista desplegable simple no permite encontrar uno concreto
 * (se abre a mitad del alfabeto y no hay dónde escribir). Aquí se busca por nombre,
 * NIF o código de cliente y se ve la ficha resumida de cada uno.
 */
export default function ClientePicker({ clientes = [], value, onChange, placeholder = 'Seleccionar cliente', id }) {
  const [open, setOpen] = useState(false);
  const seleccionado = clientes.find(c => c.id === value);

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button
          id={id}
          type="button"
          variant="outline"
          role="combobox"
          aria-expanded={open}
          className="w-full justify-between font-normal"
        >
          <span className={cn('truncate', !seleccionado && 'text-muted-foreground')}>
            {seleccionado?.name || placeholder}
          </span>
          <ChevronsUpDown className="ml-2 h-4 w-4 shrink-0 opacity-50" />
        </Button>
      </PopoverTrigger>
      <PopoverContent
        align="start"
        className="z-[60] w-[var(--radix-popover-trigger-width)] min-w-[16rem] p-0"
      >
        <Command>
          <CommandInput placeholder="Buscar por nombre, NIF o código…" />
          <CommandList className="max-h-72">
            <CommandEmpty>No se encontró ningún cliente.</CommandEmpty>
            <CommandGroup>
              {clientes.map(cliente => (
                <CommandItem
                  key={cliente.id}
                  value={`${cliente.name || ''} ${cliente.nif || ''} ${cliente.codigo_cliente || ''}`}
                  onSelect={() => {
                    onChange(cliente.id);
                    setOpen(false);
                  }}
                >
                  <Check className={cn('mr-2 h-4 w-4 shrink-0', value === cliente.id ? 'opacity-100' : 'opacity-0')} />
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm">{cliente.name}</p>
                    {(cliente.codigo_cliente || cliente.nif) && (
                      <p className="truncate text-xs text-muted-foreground">
                        {[cliente.codigo_cliente, cliente.nif].filter(Boolean).join(' · ')}
                      </p>
                    )}
                  </div>
                </CommandItem>
              ))}
            </CommandGroup>
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
  );
}