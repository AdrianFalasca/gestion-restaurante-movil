// Muestra cualquier Date/ISO en horario de Buenos Aires (sólo para UI)
export function fechaARAdmin(
  value: string | Date | null | undefined,
  opts?: { segundos?: boolean }
): string {
  if (!value) return '';
  const d = value instanceof Date ? value : new Date(value);
  if (isNaN(d.getTime())) return '';

  const options: Intl.DateTimeFormatOptions = {
    timeZone: 'America/Argentina/Buenos_Aires',
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  };
  if (opts?.segundos) options.second = '2-digit';

  return new Intl.DateTimeFormat('es-AR', options).format(d);
}

