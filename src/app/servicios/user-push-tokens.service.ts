import { Injectable, inject } from '@angular/core';
import { AuthService } from './auth-service';

@Injectable({ providedIn: 'root' })
export class UserPushTokensService {
  private auth = inject(AuthService);
  private db = this.auth.supabaseService.supabase;

  // Guarda/actualiza por TOKEN (1 fila por dispositivo)
  async upsert(rol: string, token: string) {
    const r = rol.toLowerCase();
    const { error } = await this.db
      .from('user_push_tokens')
      .upsert({ rol: r, token }, { onConflict: 'token' }); // <-- clave
    if (error) throw error;
  }

  // Borra TODA la fila del dispositivo (por token)
  async removeByToken(token: string) {
    const { error } = await this.db
      .from('user_push_tokens')
      .delete()
      .eq('token', token); // <-- clave
    if (error) throw error;
  }

  // Trae tokens por roles (para enviar desde backend si querés)
  async getByRoles(roles: string[]): Promise<string[]> {
    const rs = roles.map(r => r.toLowerCase());
    const { data, error } = await this.db
      .from('user_push_tokens')
      .select('token')
      .in('rol', rs);
    if (error) throw error;
    return (data ?? []).map(r => r.token);
  }
}
