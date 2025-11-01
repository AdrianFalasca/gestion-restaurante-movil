import { Injectable, inject } from '@angular/core';
import { AuthService } from './auth-service';

export type EstadoReserva = 'pendiente'|'confirmada'|'rechazada'|'expirada'|'cancelada'|'checkin';

export interface Reserva {
  id: number;
  cliente_id: number;
  mesa_id?: number | null;
  fecha_hora: string; // ISO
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

  async crear(fechaISO: string): Promise<Reserva> {
    const clienteId = this.auth.usuarioActual?.id!;
    const { data, error } = await this.db
      .from('reservas')
      .insert({ cliente_id: clienteId, fecha_hora: fechaISO })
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

  async confirmar(reservaId: number, mesaId: number): Promise<void> {
    const { error } = await this.db
      .from('reservas')
      .update({ estado: 'confirmada', mesa_id: mesaId })
      .eq('id', reservaId);
    if (error) throw error;
    // dejá la mesa en 'reservada' para bloquear asignaciones
    const { error: e2 } = await this.db.from('mesas')
      .update({ estado: 'reservada', usuario_asignado_id: null })
      .eq('id', mesaId);
    if (e2) throw e2;
  }

  async rechazar(reservaId: number, motivo: string): Promise<void> {
    const { error } = await this.db
      .from('reservas')
      .update({ estado: 'rechazada', motivo_rechazo: motivo })
      .eq('id', reservaId);
    if (error) throw error;
  }

  async getVigentePorMesaNumero(usuarioId: number, numeroMesa: number): Promise<Reserva|null> {
    // trae reserva confirmada del usuario, en ventana válida: ahora ∈ [fecha_hora - 15m, fecha_hora + 45m]
    const { data, error } = await this.db
      .rpc('reservas_vigentes_por_usuario_y_numero', { p_usuario_id: usuarioId, p_numero_mesa: numeroMesa }); // si preferís, hacelo con selects normales (ver nota abajo)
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

  // fallback sin RPC: buscar confirmadas y filtrar por ventana en front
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
    // si creaste el RPC:
    const { error } = await this.db.rpc('reservas_expirar_vencidas');
    if (error) console.warn('RPC expirar_vencidas', error.message);
  }
}
