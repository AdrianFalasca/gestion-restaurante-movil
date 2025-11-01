import { Injectable, inject } from '@angular/core';
import { AuthService } from './auth-service';
import { SupabaseService } from './supabase-service';

@Injectable({ providedIn: 'root' })
export class UserPushTokensService {
  private supabaseService = inject(SupabaseService);
  private db = this.supabaseService.supabase;

  /**
   * Reemplaza la fila asociada al TOKEN.
   * - Borra cualquier fila previa con ese token.
   * - Inserta una nueva con rol + usuario_id actuales.
   */
  async replaceByToken(rol: string, token: string, usuarioId: number | string) {
    const r = (rol ?? '').toLowerCase();
    const uid = typeof usuarioId === 'string' ? Number(usuarioId) : usuarioId;

    // 1) borrar cualquier fila previa de ese token
    const del = await this.db.from('user_push_tokens').delete().eq('token', token);
    if (del.error) throw del.error;

    // 2) insertar la fila nueva
    const ins = await this.db.from('user_push_tokens').insert({
      rol: r,
      token,
      usuario_id: uid,
    });
    if (ins.error) throw ins.error;
  }

  /** Borra la fila del dispositivo (por token) — se usa en logout */
  async removeByToken(token: string) {
    const { error } = await this.db
      .from('user_push_tokens')
      .delete()
      .eq('token', token);
    if (error) throw error;
  }

  /** Trae tokens por roles (para envíos masivos por rol) */
  async getByRoles(roles: string[]): Promise<string[]> {
    const rs = (roles ?? []).map((r) => (r ?? '').toLowerCase());
    const { data, error } = await this.db
      .from('user_push_tokens')
      .select('token')
      .in('rol', rs);
    if (error) throw error;
    return (data ?? []).map((r) => r.token);
  }

  /** Trae tokens por usuarios específicos (array de ids) */
  async getByUserIds(usuarioIds: Array<number | string>): Promise<string[]> {
    const ids = (usuarioIds ?? []).map((v) =>
      typeof v === 'string' ? Number(v) : v
    );
    const { data, error } = await this.db
      .from('user_push_tokens')
      .select('token')
      .in('usuario_id', ids);
    if (error) throw error;
    return (data ?? []).map((r) => r.token);
  }
}
