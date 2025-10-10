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

      /** TORTA: distribución “¿Volverías?” derivada de la satisfacción: * >= 4 => "si",  3 => "tal_vez", 1..2 => "no"*/
  async distVolveria(): Promise<Record<string, number>> {
    const { data, error } = await this.db
      .from('encuestas')
      .select('satisfaccion');

    if (error) throw error;

    type VolveriaKey = 'si' | 'tal_vez' | 'no';

    const map: Record<VolveriaKey, number> = { si: 0, tal_vez: 0, no: 0 };

    (data ?? []).forEach(r => {
      const v = Number((r as any)?.satisfaccion ?? 0);
      if (v >= 4) map.si++;
      else if (v === 3) map.tal_vez++;
      else if (v > 0) map.no++;
    });
    return map;

  }

  /** BARRA: distribución de satisfacción (1..5) */
  async distSatisfaccion(): Promise<number[]> {
    const { data, error } = await this.db
      .from('encuestas')
      .select('satisfaccion');

    if (error) throw error;

    const counts = [0, 0, 0, 0, 0]; 
    (data ?? []).forEach(r => {
      const v = Number((r as any)?.satisfaccion ?? 0);
      if (v >= 1 && v <= 5) counts[v - 1]++;
    });
    return counts;
  }

  /** LÍNEA: promedio de satisfacción por día (últimos N días) */
  async promedioSatisfaccionPorDia(ultimosDias = 30): Promise<{ labels: string[]; values: number[] }> {
    const desdeISO = new Date(Date.now() - ultimosDias * 86400000).toISOString();

    const { data, error } = await this.db
      .from('encuestas')
      .select('dia, created_at, satisfaccion')
      .gte('created_at', desdeISO)
      .order('created_at', { ascending: true });

    if (error) throw error;

    const agg: Record<string, { sum: number; n: number }> = {};
    (data ?? []).forEach(r => {
      const dStr: string =
        (r as any)?.dia
          ? String((r as any).dia).slice(0, 10)
          : new Date((r as any).created_at).toISOString().slice(0, 10);

      const v = Number((r as any)?.satisfaccion ?? 0);
      if (!agg[dStr]) agg[dStr] = { sum: 0, n: 0 };
      agg[dStr].sum += v;
      agg[dStr].n += 1;
    });

    const labels = Object.keys(agg).sort();
    const values = labels.map(k => +(agg[k].sum / Math.max(1, agg[k].n)).toFixed(2));
    return { labels, values };
  }


}
