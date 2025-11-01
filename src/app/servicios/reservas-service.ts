import { Injectable, inject } from '@angular/core';
import { AuthService } from './auth-service';

export type EstadoReserva = 'pendiente'|'confirmada'|'rechazada'|'expirada'|'cancelada'|'checkin';

export interface Reserva {
  id: number;
  cliente_id: number;
  mesa_id?: number | null;
  fecha_hora: string; // ISO (con offset o UTC; la tabla debe ser timestamptz)
  estado: EstadoReserva;
  motivo_rechazo?: string | null;
  checked_in: boolean;
  created_at?: string;
  updated_at?: string;
}

@Injectable({ providedIn: 'root' })
export class ReservasService {
  private auth = inject(AuthService);
  private db = this.auth.supabaseService.supabase;

  /** Crea 1 reserva pendiente. Importante: pasá la fecha tal cual te da ion-datetime (con -03:00). */
  async crear(fechaISO: string): Promise<Reserva> {
    const user = this.auth.usuarioActual;
    if (!user) throw new Error('Usuario no autenticado');
    // defensa extra por rol (punto 24)
    if (user.rol?.toLowerCase?.() !== 'clienteregistrado') {
      throw new Error('Sólo clientes registrados pueden reservar');
    }

    // FUTURO: defensa en front + RLS en DB. Si querés, reforzá acá:
    const f = new Date(fechaISO);
    if (f <= new Date()) throw new Error('La reserva debe ser a futuro');

    const { data, error } = await this.db
      .from('reservas')
      .insert({ cliente_id: user.id, fecha_hora: fechaISO }) // <- sin toISOString()
      .select('*')
      .single();
    if (error) throw error;
    return data as Reserva;
  }

  async listarPendientes(): Promise<Reserva[]> {
    const { data, error } = await this.db
      .from('reservas')
      .select('*')
      .eq('estado', 'pendiente')
      .order('fecha_hora', { ascending: true });
    if (error) throw error;
    return data as Reserva[];
  }

  /**
   * Chequea si ya existe una reserva para esa mesa en el MISMO minuto.
   * Sirve para avisar antes de que dispare el índice único.
   */
  async existeConflictoMismoMinuto(mesaId: number, fechaISO: string): Promise<boolean> {
    // Busco candidatas de esa mesa y estados activos
    const { data, error } = await this.db
      .from('reservas')
      .select('id, fecha_hora')
      .eq('mesa_id', mesaId)
      .in('estado', ['pendiente','confirmada','checkin']);
    if (error) throw error;

    const target = new Date(fechaISO);
    target.setSeconds(0, 0);

    return (data ?? []).some((r: any) => {
      const d = new Date(r.fecha_hora);
      d.setSeconds(0, 0);
      return d.getTime() === target.getTime();
    });
  }

  /**
   * Confirma una reserva sobre una mesa (marca la reserva, y deja la mesa en 'reservada').
   * Incluye chequeo previo + manejo de 23505 si el índice único rechaza.
   */
  async confirmar(reservaId: number, mesaId: number): Promise<void> {
    // obtengo la fecha de la reserva para calcular el minuto
    const { data: r, error: e0 } = await this.db
      .from('reservas')
      .select('fecha_hora')
      .eq('id', reservaId)
      .maybeSingle();
    if (e0) throw e0;
    if (!r?.fecha_hora) throw new Error('Reserva inexistente');

    // aviso temprano si choca
    if (await this.existeConflictoMismoMinuto(mesaId, r.fecha_hora)) {
      throw new Error('Ya existe una reserva para esa mesa en ese minuto');
    }

    // intento confirmar + reservar mesa (si choca, capturo 23505 más abajo)
    try {
      const { error } = await this.db
        .from('reservas')
        .update({ estado: 'confirmada', mesa_id: mesaId })
        .eq('id', reservaId);
      if (error) throw error;

      const { error: e2 } = await this.db
        .from('mesas')
        .update({ estado: 'reservada', usuario_asignado_id: null })
        .eq('id', mesaId);
      if (e2) throw e2;
    } catch (err: any) {
      // Si tenés índice único (mesa_id, date_trunc('minute', fecha_hora)) con estados activos,
      // el choque va a venir como 23505.
      if (String(err?.code) === '23505') {
        throw new Error('Conflicto: esa mesa ya está reservada en ese minuto.');
      }
      throw err;
    }
  }

  async rechazar(reservaId: number, motivo: string): Promise<void> {
    const { error } = await this.db
      .from('reservas')
      .update({ estado: 'rechazada', motivo_rechazo: motivo })
      .eq('id', reservaId);
    if (error) throw error;
  }

  // ------ Punto 26 (vigente / check-in) ------
  async getVigentePorMesaNumero(usuarioId: number, numeroMesa: number): Promise<Reserva|null> {
    const { data, error } = await this.db
      .rpc('reservas_vigentes_por_usuario_y_numero', { p_usuario_id: usuarioId, p_numero_mesa: numeroMesa });
    if (error) throw error;
    return (data?.[0] ?? null) as Reserva | null;
  }

  async marcarCheckin(reservaId: number): Promise<void> {
    const { error } = await this.db
      .from('reservas')
      .update({ checked_in: true, estado: 'checkin' })
      .eq('id', reservaId);
    if (error) throw error;
  }

  async getConfirmadasDelUsuario(usuarioId: number): Promise<Reserva[]> {
    const { data, error } = await this.db
      .from('reservas')
      .select('*')
      .eq('cliente_id', usuarioId)
      .eq('estado', 'confirmada');
    if (error) throw error;
    return (data ?? []) as Reserva[];
  }

  async expirarVencidas(): Promise<void> {
    const { error } = await this.db.rpc('reservas_expirar_vencidas');
    if (error) console.warn('RPC expirar_vencidas', error.message);
  }
}
