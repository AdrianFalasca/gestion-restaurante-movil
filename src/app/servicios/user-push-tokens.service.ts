import { Injectable, inject } from '@angular/core';
import { AuthService } from './auth-service';

@Injectable({ providedIn: 'root' })
export class UserPushTokensService {
  private auth = inject(AuthService);
  private db = this.auth.supabaseService.supabase;
  // Guarda/actualiza un (rol, token)
  async upsert(rol: string, token: string) {
    const { error } = await this.db
      .from('user_push_tokens')
      .upsert({ rol, token }, { onConflict: 'rol, token' });
    if (error) throw error;
  }

  // Borra un (rol, token) — para logout
  async remove(rol: string, token: string) {
    const { error } = await this.db
      .from('user_push_tokens')
      .delete()
      .eq('rol', rol)
      .eq('token', token);
    if (error) throw error;
  }

  // Trae tokens por roles (para enviar desde backend/edge func si lo necesitás del lado app)
  async getByRoles(roles: string[]): Promise<string[]> {
    const { data, error } = await this.db
      .from('user_push_tokens')
      .select('token')
      .in('rol', roles);
    if (error) throw error;
    return (data ?? []).map(r => r.token);
  }
}
