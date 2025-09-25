import { Injectable, inject } from '@angular/core';
import { AuthService } from './auth-service';

export interface EsperaItem {
  id: number;              // int8 en DB
  usuario_id: number;      // int8 en DB
  tamanio_grupo?: number | null;
  notas?: string | null;
  creado_en?: string;      // mapeo de fecha_ingreso
  estado?: string | null;
}

@Injectable({ providedIn: 'root' })
export class EsperaService {
  private auth = inject(AuthService);
  private db = this.auth.supabaseService.supabase;

  /** Inserta una fila en lista_espera usando el usuario actual */
  async anotarme(): Promise<void> {
    const usuario = this.auth.usuarioActual;
    if (!usuario?.id) throw new Error('Usuario no encontrado (id)');

    const { error } = await this.db
      .from('lista_espera')
      .insert({ usuario_id: usuario.id, estado: 'esperando' });

    if (error) throw error;
  }

  /** Trae la lista de espera activa */
  async listarActivos(): Promise<EsperaItem[]> {
    const { data, error } = await this.db
      .from('lista_espera')
      .select(`
        id,
        usuario_id,
        fecha_ingreso,
        estado
      `)
      .eq('estado', 'esperando')
      .order('fecha_ingreso', { ascending: true });

    if (error) throw error;

    return (data ?? []).map((r: any) => ({
      id: r.id as number,
      usuario_id: r.usuario_id as number,
      creado_en: r.fecha_ingreso as string,
      estado: r.estado as string,
      // estos campos no existen en tu tabla hoy:
      tamanio_grupo: null,
      notas: null,
    })) as EsperaItem[];
  }

  // espera-service.ts
  async marcarAtendido(esperaId: number): Promise<void> {
    const { error } = await this.db
      .from('lista_espera')
      .update({ estado: 'atendido' })
      .eq('id', esperaId);
    if (error) throw error;
  }

}
