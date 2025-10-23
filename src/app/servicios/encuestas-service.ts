import { Injectable, inject } from '@angular/core';
import { AuthService } from './auth-service';
import { fechaHoraArgentinaNow } from '../utilidades/fechaHoraArgentinaNow';

@Injectable({ providedIn: 'root' })
export class EncuestaService {
  private auth = inject(AuthService);
  private db = this.auth.supabaseService.supabase;

  // ---- Helpers --------------------------------------------------------------
  private validarLikert(nombre: string, v: unknown) {
    const n = Number(v);
    if (!Number.isFinite(n) || n < 1 || n > 5) {
      throw new Error(`El campo "${nombre}" debe estar entre 1 y 5.`);
    }
    return n;
  }

  /**
   * Crea una encuesta para el usuario actual.
   * No se envía `dia` para que use el DEFAULT (timezone AR) de la tabla.
   * Lanza error si ya existe la encuesta de hoy (unique id_cliente+dia).
   *
   * Ahora exige los 7 campos nuevos (1..5), todos NOT NULL en la DB:
   *  - calidad_comida
   *  - limpieza_establecimiento
   *  - rapidez_atencion
   *  - rapidez_entrega
   *  - amabilidad_personal
   *  - precio_calidad
   *  - probabilidad_recomendar
   *
   * `satisfaccion` y `comentario` son opcionales.
   */

  async crearEncuesta(
    params: {
      calidad_comida: number;
      limpieza_establecimiento: number;
      rapidez_atencion: number;
      rapidez_entrega: number;
      amabilidad_personal: number;
      precio_calidad: number;
      probabilidad_recomendar: number;
      // opcionales:
      satisfaccion?: number | null;
      comentario?: string | null;
    }
  ): Promise<void> {
    const usuario = this.auth.usuarioActual;
    if (!usuario?.id) throw new Error('Usuario no encontrado (id)');

    // Validaciones 1..5 (obligatorios)
    const calidad_comida = this.validarLikert('calidad_comida', params.calidad_comida);
    const limpieza_establecimiento = this.validarLikert('limpieza_establecimiento', params.limpieza_establecimiento);
    const rapidez_atencion = this.validarLikert('rapidez_atencion', params.rapidez_atencion);
    const rapidez_entrega = this.validarLikert('rapidez_entrega', params.rapidez_entrega);
    const amabilidad_personal = this.validarLikert('amabilidad_personal', params.amabilidad_personal);
    const precio_calidad = this.validarLikert('precio_calidad', params.precio_calidad);
    const probabilidad_recomendar = this.validarLikert('probabilidad_recomendar', params.probabilidad_recomendar);

    // Opcionales (si vienen, también valida rango)
    let satisfaccion: number | null = null;
    if (params.satisfaccion != null) {
      satisfaccion = this.validarLikert('satisfaccion', params.satisfaccion);
    }

    const comentario = params.comentario ?? null;

    const { error } = await this.db.from('encuestas').insert({
      id_cliente: usuario.id,
      satisfaccion,
      comentario,
      calidad_comida,
      limpieza_establecimiento,
      rapidez_atencion,
      rapidez_entrega,
      amabilidad_personal,
      precio_calidad,
      probabilidad_recomendar,
    });

    if (error) {
      if ((error as any).code === '23505') {
        // unique (id_cliente, dia)
        throw new Error('Ya cargaste tu encuesta de hoy.');
      }
      throw error;
    }
  }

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
        calidad_comida,
        limpieza_establecimiento,
        rapidez_atencion,
        rapidez_entrega,
        amabilidad_personal,
        precio_calidad,
        probabilidad_recomendar,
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

  /**
   * TORTA: distribución “¿Volverías? Recomendarias? ” usando probabilidad_recomendar:
   *  >= 4 => "si",  3 => "tal_vez",  1..2 => "no"
   */
  async distVolveria(): Promise<Record<'si' | 'tal_vez' | 'no', number>> {
    const { data, error } = await this.db
      .from('encuestas')
      .select('probabilidad_recomendar');

    if (error) throw error;

    const map = { si: 0, tal_vez: 0, no: 0 } as Record<'si' | 'tal_vez' | 'no', number>;

    (data ?? []).forEach(r => {
      const v = Number((r as any)?.probabilidad_recomendar ?? 0);
      if (v >= 4) map.si++;
      else if (v === 3) map.tal_vez++;
      else if (v >= 1) map.no++;
    });
    return map;
  }

  /** BARRA: distribución de satisfaccion (1..5) */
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

  /**
   * Ssi el usuario actual esta habilitado para realizar encuesta el dia de hoy devuelve true
   * false en caso contrario o null si hay un error
   * @returns 
   */
  async traerUsuarioHabilitadoEncuesta() {
    let respuesta = false;
    if (this.auth.usuarioActual?.id) {
      const hoy = fechaHoraArgentinaNow().split('T')[0]; // '2025-10-23'
      const { data: existentes, error } = await this.db
        .from("encuestas")
        .select("*")
        .eq("id_cliente", this.auth.usuarioActual?.id)
        .eq("dia", hoy);

      if (error) throw error;
      if (existentes && existentes.length > 0) {
        respuesta = true;
      }
    }
    return respuesta;
  }
}
