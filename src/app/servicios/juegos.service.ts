import { Injectable, inject } from '@angular/core';
import { SupabaseService } from './supabase-service';
import { PedidosService } from './pedidos.service';

type JuegoClave = 'tateti' | 'ahorcado' | 'mayor_menor';

@Injectable({ providedIn: 'root' })
export class JuegosService {
  private supa = inject(SupabaseService);
  private pedidos = inject(PedidosService);

  /**
   * Congela el primer intento global (PK: pedido_id). Si fue el primero y ganó,
   * aplica el DESCUENTO como % (convertido a MONTO) en pedidos.descuento, solo si está NULL.
   */
  async registrarIntentoYAplicarDescuento(
    pedidoId: number,
    juego: JuegoClave,
    gano: boolean,
    descuentoPorcentaje: number
  ): Promise<{ esPrimerIntento: boolean; descuentoAplicado: boolean; descuentoValor: number | null }> {

    // 1) Intentar “congelar” el primer intento global (si ya existe, no inserta nada)
    const { data: inserted, error: upsertErr } = await this.supa.supabase
      .from('primer_intento_pedido')
      .upsert(
        [{ pedido_id: pedidoId, juego, gano }],
        { onConflict: 'pedido_id', ignoreDuplicates: true }
      )
      .select(); // si insertó → 1 fila; si estaba, → []

    if (upsertErr) throw upsertErr;

    const esPrimerIntento = Array.isArray(inserted) && inserted.length > 0;

    // 2) Si no es primer intento, o no ganó, no hay descuento
    if (!esPrimerIntento || !gano) {
      return { esPrimerIntento, descuentoAplicado: false, descuentoValor: null };
    }

    // 3) Primer intento + ganó → aplicar % (solo si pedidos.descuento está NULL)
    const { aplicado, porcentaje } = await this.pedidos.aplicarDescuentoPorcentaje(pedidoId, descuentoPorcentaje);

    return { esPrimerIntento: true, descuentoAplicado: aplicado, descuentoValor: porcentaje };

  }
}
