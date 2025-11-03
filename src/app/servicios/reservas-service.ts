import { Injectable, inject } from '@angular/core';
import { AuthService } from './auth-service';
import { Rol } from '../enums/enums';

export type EstadoReserva = 'pendiente'|'confirmada'|'rechazada'|'expirada'|'cancelada'|'checkin';

export interface Reserva {
  id: number;
  cliente_id: number;
  mesa_id?: number | null;
  fecha_hora: string; 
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
  const user = this.auth.usuarioActual;
  if (!user) throw new Error('Usuario no autenticado');

  
  const esClienteRegistrado =
    user.rol === Rol.ClienteRegistrado ||
    (String(user.rol).toLowerCase().includes('cliente') && String(user.rol).toLowerCase().includes('registr'));

  if (!esClienteRegistrado) {
    throw new Error('Sólo clientes registrados pueden reservar');
  }

  
  const f = new Date(fechaISO);
  if (isNaN(f.getTime())) throw new Error('Fecha inválida');

  const ahora = new Date();
  if (f.getTime() <= ahora.getTime()) {
    throw new Error('La reserva debe ser a futuro');
  }

 const { error } = await this.db
  .from('reservas')
  .insert({ cliente_id: user.id, fecha_hora: fechaISO }); // ✅

if (error) throw error;


return { } as any; 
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

 
  async existeConflictoMismoMinuto(mesaId: number, fechaISO: string): Promise<boolean> {
    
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

 
  async confirmar(reservaId: number, mesaId: number): Promise<void> {
   
    const { data: r, error: e0 } = await this.db
      .from('reservas')
      .select('fecha_hora')
      .eq('id', reservaId)
      .maybeSingle();
    if (e0) throw e0;
    if (!r?.fecha_hora) throw new Error('Reserva inexistente');

    if (await this.existeConflictoMismoMinuto(mesaId, r.fecha_hora)) {
      throw new Error('Ya existe una reserva para esa mesa en ese minuto');
    }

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
