import { Injectable, inject } from '@angular/core';
import { SupabaseService } from './supabase-service';

export type ChatMensaje = {
  id: number;
  numero_de_mesa: number;
  autor_uid: string;
  autor_perfil: 'cliente' | 'mozo';
  texto: string;
  created_at: string;
  autor_nombre?: string;
};

@Injectable({ providedIn: 'root' })
export class ChatService {
  private sb = inject(SupabaseService);

  async listarMensajes(mesaNumero: number, limite = 100): Promise<ChatMensaje[]> {
    const { data, error } = await this.sb.supabase
      .from('chat_mensajes')
      .select('*')
      .eq('numero_de_mesa', mesaNumero)
      .order('created_at', { ascending: true })
      .limit(limite);
    if (error) throw error;
    return data as ChatMensaje[];
  }

  onMensajeNuevo(mesaNumero: number, cb: (m: ChatMensaje) => void) {
    const ch = this.sb.supabase
      .channel(`chat_mesa_${mesaNumero}`)
      .on('postgres_changes', {
        event: 'INSERT', schema: 'public', table: 'chat_mensajes',
        filter: `numero_de_mesa=eq.${mesaNumero}`
      }, (payload) => cb(payload.new as ChatMensaje))
      .subscribe();
    return ch; 
  }


  async enviarMensaje(mesaNumero: number, perfil: ChatMensaje['autor_perfil'], texto: string, autor_nombre?: string) {
    const { data: u } = await this.sb.supabase.auth.getUser();
    const uid = u.user?.id;
    if (!uid) throw new Error('Sesión inválida');

    const payload: any = {
      numero_de_mesa: mesaNumero, 
      autor_uid: uid,
      autor_perfil: perfil,
      texto,
    };

    if (autor_nombre) payload.autor_nombre = autor_nombre; 

    const { error } = await this.sb.supabase.from('chat_mensajes').insert(payload);
    if (error) throw error;
  }

}
