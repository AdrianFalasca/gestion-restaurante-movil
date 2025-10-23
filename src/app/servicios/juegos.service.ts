import { Injectable, inject } from '@angular/core';
import { SupabaseService } from './supabase-service';
import { PedidosService } from './pedidos.service';
import { UsuarioService } from './usuario-service';

type JuegoClave = 'tateti' | 'ahorcado' | 'mayor_menor';

type ResIntento = {
  esPrimerIntento: boolean;
  descuentoAplicado: boolean;
  descuentoValor: number | null;
  // si NO fue primer intento, devolvemos cómo fue ese primer registro real
  primerRegistro?: { juego: JuegoClave; gano: boolean };
};

@Injectable({ providedIn: 'root' })
export class JuegosService {
  private supa = inject(SupabaseService);
  private pedidos = inject(PedidosService);
  private usuarios = inject(UsuarioService);
  /**
   * Congela el primer intento global (PK: pedido_id). Si fue el primero y ganó,
   * aplica el DESCUENTO como % (convertido a MONTO) en pedidos.descuento, solo si está NULL.
   * Si el usuario es ANÓNIMO, no registra nada (off the record) y no aplica descuento.
   */
  async registrarIntentoYAplicarDescuento(
    pedidoId: number,
    juego: JuegoClave,
    gano: boolean,
    descuentoPorcentaje: number
  ): Promise<ResIntento> {

    // 🔐 Corte por elegibilidad: solo clientes registrados pueden obtener descuento
    const elegible = await this.usuarios.esClienteRegistrado(); // usa tu UsuarioService
    if (!elegible) {
      return {
        esPrimerIntento: false,
        descuentoAplicado: false,
        descuentoValor: null,
        // sin primerRegistro porque no escribimos ni consultamos la tabla
      };
    }

    // 1) Intentar “congelar” el primer intento global (si ya existe, no inserta nada)
    const { data: inserted, error: upsertErr } = await this.supa.supabase
      .from('primer_intento_pedido')
      .upsert(
        [{ pedido_id: pedidoId, juego, gano }],
        { onConflict: 'pedido_id', ignoreDuplicates: true }
      )
      .select(); // si insertó → [row]; si ya existía → []

    if (upsertErr) throw upsertErr;

    const esPrimerIntento = Array.isArray(inserted) && inserted.length > 0;

    // 2) NO fue primer intento → traer el primer registro real para poder explicar el motivo
    if (!esPrimerIntento) {
      const { data: first, error: selErr } = await this.supa.supabase
        .from('primer_intento_pedido')
        .select('juego, gano')
        .eq('pedido_id', pedidoId)
        .maybeSingle(); // null si no hay; no debería pasar por la PK

      if (selErr) throw selErr;

      return {
        esPrimerIntento: false,
        descuentoAplicado: false,
        descuentoValor: null,
        primerRegistro: first
          ? { juego: first.juego as JuegoClave, gano: !!first.gano }
          : undefined,
      };
    }

    // 3) Fue primer intento, pero NO ganó → no hay descuento
    if (!gano) {
      return { esPrimerIntento: true, descuentoAplicado: false, descuentoValor: null };
    }

    // 4) Fue primer intento y ganó → aplicar % (solo si pedidos.descuento está NULL)
    const { aplicado, porcentaje } = await this.pedidos.aplicarDescuentoPorcentaje(
      pedidoId,
      descuentoPorcentaje
    );

    return {
      esPrimerIntento: true,
      descuentoAplicado: aplicado,
      descuentoValor: porcentaje,
    };
  }
}
