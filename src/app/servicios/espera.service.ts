import { Injectable, inject } from '@angular/core';
import { AuthService } from './auth-service';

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
      .insert({ usuario_id: usuario.id });

    if (error) throw error;
  }
}