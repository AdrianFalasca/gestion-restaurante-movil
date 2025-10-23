export function fechaHoraArgentinaNow(): string {
  const ahora = new Date();

  const partes = new Intl.DateTimeFormat('es-AR', {
    timeZone: 'America/Argentina/Buenos_Aires',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false
  }).formatToParts(ahora);

  let year = '', month = '', day = '', hour = '', minute = '', second = '';

  for (const parte of partes) {
    switch (parte.type) {
      case 'year': year = parte.value; break;
      case 'month': month = parte.value; break;
      case 'day': day = parte.value; break;
      case 'hour': hour = parte.value; break;
      case 'minute': minute = parte.value; break;
      case 'second': second = parte.value; break;
    }
  }

  return `${year}-${month}-${day}T${hour}:${minute}:${second}`;
}