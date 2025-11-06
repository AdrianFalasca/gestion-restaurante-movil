
export const BA_TZ = 'America/Argentina/Buenos_Aires';


export function fechaAdminDisplay(isoUTC: string | Date): string {
  const d = typeof isoUTC === 'string' ? new Date(isoUTC) : isoUTC;
  const f = new Intl.DateTimeFormat('es-AR', {
    timeZone: BA_TZ, weekday: 'short', day: '2-digit', month: '2-digit',
    hour: '2-digit', minute: '2-digit', hour12: false
  });
  return f.format(d).replace(',', '');
}


export function horaDisplayBA(isoUTC: string | Date): string {
  const d = typeof isoUTC === 'string' ? new Date(isoUTC) : isoUTC;
  const f = new Intl.DateTimeFormat('es-AR', {
    timeZone: BA_TZ, hour: '2-digit', minute: '2-digit', hour12: false
  });
  return f.format(d);
}
