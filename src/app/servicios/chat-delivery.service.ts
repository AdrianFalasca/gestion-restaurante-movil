import { Injectable, inject } from '@angular/core';
import { AuthService } from './auth-service';

export type ChatSenderRole = 'cliente_registrado' | 'delivery';

export interface ChatMessage {
  id: number;
  pedido_id: number;
  sender_id: string;
  sender_role: ChatSenderRole;
  message: string;
  created_at: string;
  read_by_cliente: boolean;
  read_by_delivery: boolean;
}

@Injectable({ providedIn: 'root' })
export class ChatDeliveryService {
  private auth = inject(AuthService);
  private supa = this.auth.supabaseService.supabase;

  /** 📜 Trae los últimos mensajes del chat por pedido */
  async listarMensajes(pedidoId: number, limit = 100): Promise<ChatMessage[]> {
    const { data, error } = await this.supa
      .from('chat_delivery_messages')
      .select('*')
      .eq('pedido_id', pedidoId)
      .order('created_at', { ascending: true })
      .limit(limit);

    if (error) throw error;
    return (data ?? []) as ChatMessage[];
  }

  /** ✉️ Envía un nuevo mensaje */
  async enviarMensaje(pedidoId: number, texto: string, senderRole: ChatSenderRole): Promise<void> {
    const uid = this.auth.usuarioActual?.auth_user_id;
    if (!uid) throw new Error('Usuario no autenticado');

    const { error } = await this.supa.from('chat_delivery_messages').insert({
      pedido_id: pedidoId,
      sender_id: uid,
      sender_role: senderRole,
      message: texto,
    });

    if (error) throw error;
  }

  /** 🔔 Suscribe en tiempo real a nuevos mensajes de un pedido */
  suscribirseMensajes(pedidoId: number, onInsert: (msg: ChatMessage) => void) {
    const canal = this.supa
      .channel(`chat-delivery-${pedidoId}`)
      .on(
        'postgres_changes',
        {
          event: 'INSERT',
          schema: 'public',
          table: 'chat_delivery_messages',
          filter: `pedido_id=eq.${pedidoId}`,
        },
        (payload) => {
          const msg = payload.new as ChatMessage;
          onInsert(msg);
        }
      )
      .subscribe();

    return () => this.supa.removeChannel(canal);
  }

  /** 👤 Nombre, apellido y dirección del cliente del pedido */
  async obtenerInfoClienteDePedido(
    pedidoId: number
  ): Promise<{ nombre: string; apellido: string; direccion: string | null } | null> {
    const { data, error } = await this.supa
      .from('pedidos')
      .select(`
        direccion_texto,
        usuario_id,
        usuario:usuario_id ( nombre, apellido )
      `)
      .eq('id', pedidoId)
      .maybeSingle();

    if (error) throw error;
    if (!data) return null;

    const user = Array.isArray(data.usuario) ? data.usuario[0] : data.usuario;
    const nombre = user?.nombre ?? '';
    const apellido = user?.apellido ?? '';
    const direccion = data.direccion_texto ?? null;

    return { nombre, apellido, direccion };
  }
}
