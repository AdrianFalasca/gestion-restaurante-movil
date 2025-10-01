import { inject, Injectable } from '@angular/core';
import { SupabaseService } from './supabase-service';
import { PedidoDetalle } from '../interfaces/interfaces';

@Injectable({
  providedIn: 'root'
})
export class PedidoDetalleService {
  private sb = inject(SupabaseService);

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
}
