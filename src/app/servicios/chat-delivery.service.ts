// src/app/servicios/chat-delivery.service.ts
import { Injectable, inject } from '@angular/core';
import { lastValueFrom } from 'rxjs';
import { AuthService } from './auth-service';
import { PushService } from './push-service'; // 👈 importa tu servicio de push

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
  private push = inject(PushService);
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

  /** ✉️ Envía un nuevo mensaje + 🔔 push al destinatario (SIN link) */
  async enviarMensaje(pedidoId: number, texto: string, senderRole: ChatSenderRole): Promise<void> {
    const uid = this.auth.usuarioActual?.auth_user_id;
    if (!uid) throw new Error('Usuario no autenticado');

    // 1) Insertar mensaje
    const { error } = await this.supa.from('chat_delivery_messages').insert({
      pedido_id: pedidoId,
      sender_id: uid,
      sender_role: senderRole,
      message: texto,
    });
    if (error) throw error;

    // 2) Enviar push simple (solo título + body), SIN url
    const snippet = texto.length > 80 ? texto.slice(0, 77) + '…' : texto;

    try {
      if (senderRole === 'cliente_registrado') {
        // Cliente → notificar a TODOS los delivery
        await lastValueFrom(
          this.push.enviarPushPorRol(
            ['delivery'],
            'Nuevo mensaje del cliente',
            `Pedido #${pedidoId}: ${snippet}`
          )
        );
      } else {
        // Delivery → notificar SOLO al cliente dueño del pedido
        const userId = await this.obtenerUsuarioIdDePedido(pedidoId);
        if (userId) {
          await lastValueFrom(
            this.push.enviarPushAUsuario(
              userId,
              'Nuevo mensaje del repartidor',
              snippet || `Mensaje en tu Pedido #${pedidoId}`
              // 👆 sin data/url
            )
          );
        }
      }
    } catch (e) {
      console.warn('[chat] fallo envío de push (no bloquea el chat):', e);
    }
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

    const user = Array.isArray((data as any).usuario) ? (data as any).usuario[0] : (data as any).usuario;
    const nombre = user?.nombre ?? '';
    const apellido = user?.apellido ?? '';
    const direccion = (data as any).direccion_texto ?? null;

    return { nombre, apellido, direccion };
  }

  /** 🔎 userId del cliente dueño del pedido (para push 1-a-1) */
  private async obtenerUsuarioIdDePedido(pedidoId: number): Promise<number | null> {
    const { data, error } = await this.supa
      .from('pedidos')
      .select('usuario_id')
      .eq('id', pedidoId)
      .maybeSingle();

    if (error) throw error;
    return data?.usuario_id ?? null;
  }
}
