import { Reserva, EstadoReserva } from 'src/app/servicios/reservas-service';

export type ChipTone = 'success'|'warning'|'danger'|'medium'|'primary';

export interface ReservaUI {
  id: number;
  estado: EstadoReserva;
  fechaUTC: Date;
  ventanaInicioUTC: Date;
  ventanaFinUTC: Date;
  fechaStr: string;      
  ventanaStr: string;    
  titulo: string;        
  subtitulo: string;     
  detalle: string;       
  chipTone: ChipTone;    
}

const BA_TZ = 'America/Argentina/Buenos_Aires';
const fmtDiaHoraBA = new Intl.DateTimeFormat('es-AR', {
  timeZone: BA_TZ, weekday: 'short', day: '2-digit', month: '2-digit',
  hour: '2-digit', minute: '2-digit', hour12: false
});
const fmtHoraBA = new Intl.DateTimeFormat('es-AR', {
  timeZone: BA_TZ, hour: '2-digit', minute: '2-digit', hour12: false
});

function addMinutes(d: Date, minutes: number): Date {
  return new Date(d.getTime() + minutes * 60_000);
}
function fDiaHoraBA(d: Date): string {
  return fmtDiaHoraBA.format(d).replace(',', '');
}
function fHoraBA(d: Date): string {
  return fmtHoraBA.format(d);
}

export function toReservaUI(r: Reserva, graceMinutes = 45): ReservaUI {
  const now = new Date();
  const fechaUTC = new Date(r.fecha_hora);
  const vIni = addMinutes(fechaUTC, -graceMinutes);
  const vFin = addMinutes(fechaUTC, +graceMinutes);

  const fechaStr = fDiaHoraBA(fechaUTC);
  const ventanaStr = `${fHoraBA(vIni)} – ${fHoraBA(vFin)}`;

  // --- NUEVO: detectar mesa de forma tolerante ---
  const mesaNumero: number | null =
    (r as any).mesa_numero ?? (r as any).mesaNumero ?? (r as any).mesa?.numero ?? null;
  const mesaLabel = mesaNumero ? `Mesa Nº ${mesaNumero}` : '';
  let titulo = '', subtitulo = '', chipTone: ChipTone = 'medium';

  switch (r.estado) {
    case 'pendiente':
      titulo = 'Reserva pendiente'; chipTone = 'warning';
      if (now < vIni) subtitulo = `Si se confirma, podrás ingresar desde las ${fHoraBA(vIni)}.`;
      else if (now <= vFin) subtitulo = `Si se confirma, ya podrías ingresar (ventana vigente).`;
      else subtitulo = `Si se confirma, la ventana ya pasó (${ventanaStr}).`;
      break;
    case 'confirmada':
      titulo = 'Reserva confirmada';
      if (now < vIni) { chipTone = 'primary'; subtitulo = `Podrás ingresar desde las ${fHoraBA(vIni)}.`; }
      else if (now <= vFin) { chipTone = 'success'; subtitulo = 'Podés ingresar ahora.'; }
      else { chipTone = 'danger'; subtitulo = 'La ventana de ingreso finalizó.'; }
      break;
    case 'checkin':
      titulo = 'En curso'; chipTone = 'success'; subtitulo = 'Ingreso realizado.';
      break;
    case 'rechazada':
      titulo = 'Reserva rechazada'; chipTone = 'danger'; subtitulo = 'No disponible para ese horario.';
      break;
    case 'cancelada':
      titulo = 'Reserva cancelada'; chipTone = 'medium'; subtitulo = 'Se canceló el turno.';
      break;
    case 'expirada':
      titulo = 'Reserva expirada'; chipTone = 'danger'; subtitulo = 'Venció la ventana de 45 min.';
      break;
  }

  // Agregamos la mesa al detalle si existe
  const detalle = `Horario: ${fechaStr} · Ventana: ${ventanaStr}${mesaNumero ? ` · ${mesaLabel}` : ''}`;


  return {
    id: r.id, estado: r.estado,
    fechaUTC, ventanaInicioUTC: vIni, ventanaFinUTC: vFin,
    fechaStr, ventanaStr, titulo, subtitulo, detalle, chipTone
  };
}
