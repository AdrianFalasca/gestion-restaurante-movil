import { inject, Injectable } from '@angular/core';
import { SupabaseService } from './supabase-service';
import { PedidoDetalle } from '../interfaces/interfaces';

import { PedidosService } from './pedidos.service'; 

@Injectable({
  providedIn: 'root'
})
export class PedidoDetalleService {
  private sb = inject(SupabaseService);
 
  private pedidos = inject(PedidosService);


  /**
   * Trae todos los PedidoDetalle de la BBDD
   */
  async traerPedidoDetalle() {
    const { data, error } = await this.sb.supabase
      .from('pedido_detalle')
      .select('*')

    if (error) throw error;
    return (data);
  }

  async modificarPedidoDetalle(pedidoDetalle: PedidoDetalle) {
    const { data, error } = await this.sb.supabase
      .from("pedido_detalle").update(pedidoDetalle).eq("id", pedidoDetalle.id);
    if (error) {
      console.log(error)
    } else {
      console.log("se intenta actualizar pedidoDetalle: ", pedidoDetalle);
    }
    return { data, error };
  }

    async consultarSiDetallesListosPedidoId(pedido_id: number){
     const { data, error } = await this.sb.supabase
      .from('pedido_detalle')
      .select('*')
      .eq("pedido_id", pedido_id);

    if (error) throw error;
    return { data, error };
  }

   
  
   //  Cambia el estado de un detalle y luego verifica si el pedido quedó completo.
   
  async setEstado(detalleId: number, nuevoEstado: 'pendiente' | 'en_preparacion' | 'listo') {
    const { data, error } = await this.sb.supabase
      .from('pedido_detalle')
      .update({ estado: nuevoEstado })
      .eq('id', detalleId)
      .select('pedido_id')
      .single();

    if (error) throw error;

    
    const pedidoId = data?.pedido_id;
    if (pedidoId) {
      await this.pedidos.verificarPedidoCompleto(pedidoId);
    }

    return { data, error };
  }


  marcarEnPreparacion(detalleId: number) {
    return this.setEstado(detalleId, 'en_preparacion');
  }

  marcarListo(detalleId: number) {
    return this.setEstado(detalleId, 'listo');
  }
  
}
