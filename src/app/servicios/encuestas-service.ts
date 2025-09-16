import { Injectable, inject } from '@angular/core';
import { AuthService } from './auth-service';

@Injectable({ providedIn: 'root' })
export class EncuestaService {
  private auth = inject(AuthService);
  private db = this.auth.supabaseService.supabase;

  /**
   * crea una encuesta para el usuario actual.
   * No se envia `dia` para que use el DEFAULT (timezone AR) de la tabla.
   * Lanza un error si ya existe la encuesta de hoy (unique id_cliente+dia).
   */
  async crearEncuesta(satisfaccion: number, comentario: string | null = null): Promise<void> {
    const usuario = this.auth.usuarioActual;
    if (!usuario?.id) throw new Error('Usuario no encontrado (id)');

    const { error } = await this.db.from('encuestas').insert({
      id_cliente: usuario.id,
      satisfaccion,
      comentario,
    });

    if (error) {
      if ((error as any).code === '23505') {
        throw new Error('Ya cargaste tu encuesta de hoy.');
      }
      throw error;
    }
  }

  /**
   * Lista encuestas (últimas primero) con datos del usuario.
   * Usa el nombre real de tu FK: encuestas_id_cliente_fkey
   */
    async listarEncuestas(limit = 50) {
    const { data, error } = await this.db
        .from('encuestas')
        .select(`
        id,
        id_cliente,
        created_at,
        dia,
        satisfaccion,
        comentario,
        usuarios:usuarios!encuestas_id_cliente_fkey(id,nombre,apellido)
        `)
        .order('created_at', { ascending: false })
        .limit(limit);

    if (error) throw error;

    return (data ?? []).map((e: any) => ({
        ...e,
        usuarios: e.usuarios
        ? {
            ...e.usuarios,
            apellido: e.usuarios.apellido ? e.usuarios.apellido : 'Anónimo',
            }
        : { id: null, nombre: 'Usuario', apellido: 'Anónimo' },
    }));
    }

}
