import { Injectable, inject } from '@angular/core';
import { AuthService } from './auth-service';

@Injectable({ providedIn: 'root' })
export class UserPushTokensService {
  private auth = inject(AuthService);
  private db = this.auth.supabaseService.supabase;

  /**
   * Upsert por TOKEN (una fila por dispositivo).
   * Pisa rol y usuario_id para ese token.
   */
  async upsert(rol: string, token: string, usuarioId: number | string) {
    const r = (rol ?? '').toLowerCase();
    const uid = typeof usuarioId === 'string' ? Number(usuarioId) : usuarioId; // BIGINT en PG
    const { error } = await this.db
      .from('user_push_tokens')
      .upsert(
        { rol: r, token, usuario_id: uid },
        { onConflict: 'token' }
      );
    if (error) throw error;
  }

  /** Borra TODA la fila del dispositivo (por token) — para logout */
  async removeByToken(token: string) {
    const { error } = await this.db
      .from('user_push_tokens')
      .delete()
      .eq('token', token);
    if (error) throw error;
  }

  /** Trae tokens por roles (para envíos masivos por rol) */
  async getByRoles(roles: string[]): Promise<string[]> {
    const rs = (roles ?? []).map(r => (r ?? '').toLowerCase());
    const { data, error } = await this.db
      .from('user_push_tokens')
      .select('token')
      .in('rol', rs);
    if (error) throw error;
    return (data ?? []).map(r => r.token);
  }

  /** (Opcional) Trae tokens por una lista de usuarios específicos */
  async getByUserIds(usuarioIds: Array<number | string>): Promise<string[]> {
    const ids = (usuarioIds ?? []).map(v => (typeof v === 'string' ? Number(v) : v));
    const { data, error } = await this.db
      .from('user_push_tokens')
      .select('token')
      .in('usuario_id', ids);
    if (error) throw error;
    return (data ?? []).map(r => r.token);
  }
}
