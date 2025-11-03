// Suma +3h SOLO si el string termina en Z o +00:00 (UTC) y muestra en horario AR.
// No modifica datos, sólo formatea para visualización (admin, emails).
export function fechaAdminDisplay(value: string | Date | null | undefined): string {
  if (!value) return '';
  const raw = String(value);
  const isUTC = /Z$|\+00:00$/.test(raw);

  let d = value instanceof Date ? new Date(value.getTime()) : new Date(raw);
  if (isNaN(d.getTime())) return '';

  if (isUTC) {
    d = new Date(d.getTime() + 3 * 60 * 60 * 1000); // +3h
  }

  return new Intl.DateTimeFormat('es-AR', {
    timeZone: 'America/Argentina/Buenos_Aires',
    day: '2-digit', month: '2-digit', year: 'numeric',
    hour: '2-digit', minute: '2-digit', hour12: false
  }).format(d);
}

