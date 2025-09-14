import { Injectable, inject } from '@angular/core';
import { supabase } from './supabase-client';
import { AuthService } from './auth-service';

@Injectable({ providedIn: 'root' })
export class EsperaService {
  private auth = inject(AuthService);

  /** Inserta una fila en lista_espera usando el usuario actual */
  async anotarme(): Promise<void> {
    const usuario = this.auth.usuarioActual; // ya lo usás en Home
    if (!usuario?.id) throw new Error('Usuario no encontrado (id)');

    const { error } = await supabase
      .from('lista_espera')
      .insert({ usuario_id: usuario.id });

    if (error) throw error;
  }
}
