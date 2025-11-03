import { Injectable, inject, signal } from '@angular/core';
import { SupabaseService } from './supabase-service';
import { PedidoEstado } from 'src/app/enums/enums';
import { Pedido, PedidoDetalle } from '../interfaces/interfaces';
import type { RealtimeChannel } from '@supabase/supabase-js';


export type DetalleItem = {
  id: number;
  producto_id: number;
  producto_nombre: string;
  cantidad: number;
  precio_unitario: number;
  subtotal: number;
};


@Injectable({ providedIn: 'root' })
export class PedidosService {
  private sb = inject(SupabaseService);


private currentPedidoId = signal<number | null>(null);
setCurrentPedidoId(id: number | null) { this.currentPedidoId.set(id); }
getCurrentPedidoId(): number | null { return this.currentPedidoId(); }


  // ===== Store: "pedido actual" para que Juegos sepan dónde están parados =====
  private _pedidoActualId = signal<number | null>(null);
  pedidoActualId = this._pedidoActualId.asReadonly();
  setPedidoActualId(id: number | null) { this._pedidoActualId.set(id); }
  clearPedidoActualId() { this._pedidoActualId.set(null); }

  // (Opcional) Resolver y fijar el pedido actual en un solo paso
  async setPedidoActualPorMesaYUsuario(mesaNumero: number, usuarioId: number) {
    const ultimo = await this.obtenerUltimoPedidoPorMesaUsuario(mesaNumero, usuarioId);
    this.setPedidoActualId(ultimo?.id ?? null);
    return ultimo?.id ?? null;
  }



  // ---------- MESAS ----------
  async getMesaIdPorNumero(numeroMesa: number): Promise<number | null> {
    const { data, error } = await this.sb.supabase
      .from('mesas')
      .select('id')
      .eq('numero_de_mesa', numeroMesa)
      .maybeSingle();
    if (error) throw error;
    return data?.id ?? null;
  }

  // ---------- PEDIDOS ----------
  /** Busca el pedido pendiente de ESTA mesa + ESTE usuario */
  async obtenerPedidoPendientePorMesaNumero(mesaNumero: number, usuarioId: number): Promise<Pedido | null> {
    const mesaId = await this.getMesaIdPorNumero(mesaNumero);
    if (!mesaId) return null;

    const { data, error } = await this.sb.supabase
      .from('pedidos')
      .select('*')
      .eq('mesa_id', mesaId)
      .eq('usuario_id', usuarioId)
      .eq('estado', PedidoEstado.Pendiente) // enum
      .order('fecha_hora', { ascending: false })
      .limit(1)
      .maybeSingle();

    if (error) throw error;
    return (data as Pedido) ?? null;
  }

  /** Obtiene o crea un pedido 'pendiente' para la mesa + usuario */
  async getOrCreatePedidoPendiente(opts: { mesaNumero: number; usuarioId: number }): Promise<Pedido> {
    const existente = await this.obtenerPedidoPendientePorMesaNumero(opts.mesaNumero, opts.usuarioId);
    if (existente) return existente;

    const mesaId = await this.getMesaIdPorNumero(opts.mesaNumero);
    if (!mesaId) throw new Error('Mesa no encontrada');

    const { data, error } = await this.sb.supabase
      .from('pedidos')
      .insert({
        mesa_id: mesaId,
        usuario_id: opts.usuarioId,
        estado: PedidoEstado.Pendiente,     // enum
        total_sin_descuento: 0,
        total: 0,
      })
      .select('*')
      .single();

    if (error) throw error;
    return data as Pedido;
  }

  async cambiarEstadoPedido(pedidoId: number, nuevoEstado: PedidoEstado): Promise<void> {
    const { error } = await this.sb.supabase
      .from('pedidos')
      .update({ estado: nuevoEstado })
      .eq('id', pedidoId);
    if (error) throw error;
  }

  async actualizarPropinaYDescuento(pedidoId: number, propina: number | null, descuento: number | null): Promise<void> {
    const { error } = await this.sb.supabase
      .from('pedidos')
      .update({ propina, descuento })
      .eq('id', pedidoId);
    if (error) throw error;
    await this.recalcularTotales(pedidoId);
  }

  /** Lista pedidos con joins y filtro por estado (enum o 'todos'), con paginación simple */
  async listarPedidos(opts?: {
    estado?: PedidoEstado | 'todos';
    limit?: number;
    from?: number; // índice base 0 para .range()
    soloConMesa?: boolean;              //  NUEVO
  }): Promise<Array<Pedido & { mesa_numero?: number | null; usuario_nombre?: string | null }>> {
    const estado = opts?.estado ?? 'todos';
    const limit  = Math.max(1, opts?.limit ?? 50);
    const from   = Math.max(0, opts?.from ?? 0);
    const to     = from + limit - 1;

    let query = this.sb.supabase
      .from('pedidos')
      .select(`
        *,
        mesas:mesa_id ( numero_de_mesa ),
        usuarios:usuario_id ( nombre, apellido )
      `)
      .order('fecha_hora', { ascending: false })
      .range(from, to);

    if (estado !== 'todos') {
      query = query.eq('estado', estado as unknown as string); // enum → string para el filtro
    }

      // 👇 Filtra “salón = tiene mesa”
    if (opts?.soloConMesa) query = query.not('mesa_id', 'is', null);


    const { data, error } = await query;
    if (error) throw error;

    return (data ?? []).map((r: any) => ({
      ...(r as Pedido),
      mesa_numero: r.mesas?.numero_de_mesa ?? null,
      usuario_nombre: [r.usuarios?.nombre, r.usuarios?.apellido].filter(Boolean).join(' ') || null,
    }));
  }

  /** Cuenta pedidos por estado para paginar */
  async contarPedidos(
    estado?: PedidoEstado | 'todos',
    opts?: { soloConMesa?: boolean }    
  ): Promise<number> {
    let q = this.sb.supabase
      .from('pedidos')
      .select('id', { count: 'exact', head: true });

    if (estado && estado !== 'todos') {
      q = q.eq('estado', estado as unknown as string);
    }
    if (opts?.soloConMesa) {
      q = q.not('mesa_id', 'is', null);  // 👈 “salón = tiene mesa”
    }

    const { count, error } = await q;
    if (error) throw error;
    return count ?? 0;
  }


  // ---------- DETALLE ----------
  async listarDetalle(pedidoId: number): Promise<PedidoDetalle[]> {
    const { data, error } = await this.sb.supabase
      .from('pedido_detalle')
      .select('*')
      .eq('pedido_id', pedidoId)
      .order('id', { ascending: true });

    if (error) throw error;
    return (data as PedidoDetalle[]) ?? [];
  }

  /** (Modo antiguo) Inserta siempre una fila nueva */
  async agregarItem(params: {
    pedidoId: number;
    productoId: number;
    cantidad: number;
    precioUnitario: number; // SIEMPRE desde DB, no confíes en el cliente
  }): Promise<void> {
    const cantidad = Math.max(1, params.cantidad | 0);
    const precio = Number(params.precioUnitario);
    const subtotal = cantidad * precio;

    const { error: err1 } = await this.sb.supabase.from('pedido_detalle').insert({
      pedido_id: params.pedidoId,
      producto_id: params.productoId,
      cantidad,
      precio_unitario: precio,
      subtotal,
      estado: 'pendiente',
    });
    if (err1) throw err1;

    await this.recalcularTotales(params.pedidoId);
  }

  /** Suma cantidad en la ÚNICA fila 'pendiente' por producto (si no existe, crea). */
  async agregarItemConsolidando(params: {
    pedidoId: number;
    productoId: number;
    cantidad: number;        // >=1
    precioUnitario: number;  // desde DB
  }): Promise<void> {
    const cant = Math.max(1, params.cantidad | 0);
    const precio = Number(params.precioUnitario);

    // Fila PENDIENTE para este producto
    const { data: fila, error: e1 } = await this.sb.supabase
      .from('pedido_detalle')
      .select('id, cantidad')
      .eq('pedido_id', params.pedidoId)
      .eq('producto_id', params.productoId)
      .eq('estado', 'pendiente')
      .maybeSingle();
    if (e1) throw e1;

    if (fila?.id) {
      const nuevaCantidad = Number(fila.cantidad) + cant;
      const nuevoSubtotal = nuevaCantidad * precio;

      const { error: e2 } = await this.sb.supabase
        .from('pedido_detalle')
        .update({ cantidad: nuevaCantidad, precio_unitario: precio, subtotal: nuevoSubtotal })
        .eq('id', fila.id);
      if (e2) throw e2;
    } else {
      const { error: e3 } = await this.sb.supabase.from('pedido_detalle').insert({
        pedido_id: params.pedidoId,
        producto_id: params.productoId,
        cantidad: cant,
        precio_unitario: precio,
        subtotal: cant * precio,
        estado: 'pendiente',
      });
      if (e3) throw e3;
    }

    await this.recalcularTotales(params.pedidoId);
  }

  async cambiarCantidadItem(itemId: number, nuevaCantidad: number): Promise<void> {
    const cantidad = Math.max(1, nuevaCantidad | 0);

    const { data: item, error: e1 } = await this.sb.supabase
      .from('pedido_detalle')
      .select('pedido_id, precio_unitario')
      .eq('id', itemId)
      .single();
    if (e1) throw e1;

    const subtotal = cantidad * Number(item.precio_unitario);
    const { error: e2 } = await this.sb.supabase
      .from('pedido_detalle')
      .update({ cantidad, subtotal })
      .eq('id', itemId);
    if (e2) throw e2;

    await this.recalcularTotales(item.pedido_id);
  }

  /** Marca cancelado (quedó por compatibilidad; en consolidado se borra al llegar a 0) */
  async cancelarItem(itemId: number): Promise<void> {
    const { data, error } = await this.sb.supabase
      .from('pedido_detalle')
      .update({ estado: 'cancelado', subtotal: 0, cantidad: 0 })
      .eq('id', itemId)
      .select('pedido_id')
      .single();
    if (error) throw error;

    await this.recalcularTotales(data.pedido_id);
  }

  /** Resta 1 unidad de la fila 'pendiente' del producto; si queda en 0, BORRA la fila. */
  async quitarUnaUnidadDeProducto(pedidoId: number, productoId: number): Promise<void> {
    const { data: fila, error: e1 } = await this.sb.supabase
      .from('pedido_detalle')
      .select('id, cantidad, precio_unitario')
      .eq('pedido_id', pedidoId)
      .eq('producto_id', productoId)
      .eq('estado', 'pendiente')
      .maybeSingle();
    if (e1) throw e1;
    if (!fila?.id) throw new Error('No hay unidades pendientes para quitar.');

    const cant = Number(fila.cantidad) | 0;

    if (cant > 1) {
      const nueva = cant - 1;
      const nuevoSubtotal = nueva * Number(fila.precio_unitario);
      const { error: e2 } = await this.sb.supabase
        .from('pedido_detalle')
        .update({ cantidad: nueva, subtotal: nuevoSubtotal })
        .eq('id', fila.id);
      if (e2) throw e2;
    } else {
      const { error: e3 } = await this.sb.supabase
        .from('pedido_detalle')
        .delete()
        .eq('id', fila.id);
      if (e3) throw e3;
    }

    await this.recalcularTotales(pedidoId);
  }

// ---------- TOTALES ----------
  private async recalcularTotales(pedidoId: number): Promise<void> {
    const { data: filas, error: e1 } = await this.sb.supabase
      .from('pedido_detalle')
      .select('subtotal, estado')
      .eq('pedido_id', pedidoId);
    if (e1) throw e1;

    const totalSinDesc = (filas ?? [])
      .filter(r => r.estado !== 'cancelado')
      .reduce((acc, r: any) => acc + Number(r.subtotal), 0);

    const { data: ped, error: e2 } = await this.sb.supabase
      .from('pedidos')
      .select('propina, descuento') 
      .eq('id', pedidoId)
      .single();
    if (e2) throw e2;

    const descuentoPct = Math.max(0, Number(ped?.descuento ?? 0)); 
    const propina = Number(ped?.propina ?? 0);

    // convierte % → monto para el cálculo final
    const descuentoMonto = Math.round((totalSinDesc * (descuentoPct / 100)) * 100) / 100;
    const total = Math.max(0, totalSinDesc - descuentoMonto + propina);

    const { error: e3 } = await this.sb.supabase
      .from('pedidos')
      .update({
        total_sin_descuento: totalSinDesc,
        total,
        // si querés persistir el monto calculado, agregá una columna descuento_monto y descomentá:
        // descuento_monto: descuentoMonto,
      })
      .eq('id', pedidoId);
    if (e3) throw e3;
  }


  /** Cancela la ÚLTIMA fila activa (modo “fila por toque”) */
  async cancelarUltimoItemDeProducto(pedidoId: number, productoId: number): Promise<void> {
    const { data: item, error: e1 } = await this.sb.supabase
      .from('pedido_detalle')
      .select('id')
      .eq('pedido_id', pedidoId)
      .eq('producto_id', productoId)
      .neq('estado', 'cancelado')
      .order('id', { ascending: false })
      .limit(1)
      .maybeSingle();

    if (e1) throw e1;
    if (!item?.id) throw new Error('No hay unidades para quitar de este producto.');
    await this.cancelarItem(item.id);
  }

  /** Resumen del pedido (solo filas no canceladas), agrupado por producto */
  async listarResumenPedido(pedidoId: number): Promise<Array<{
    producto_id: number;
    nombre: string;
    cantidad: number;
    precio_unitario: number;
    total: number;
  }>> {
    const { data, error } = await this.sb.supabase
      .from('pedido_detalle')
      .select('producto_id, cantidad, precio_unitario, estado, productos:producto_id (nombre)')
      .eq('pedido_id', pedidoId);

    if (error) throw error;

    const map = new Map<number, { producto_id: number; nombre: string; cantidad: number; precio_unitario: number; total: number }>();
    for (const r of (data ?? [])) {
      if (r.estado === 'cancelado') continue;
      const pid = r.producto_id as number;
      const nombre = (r as any).productos?.nombre ?? '';
      const cant = Number(r.cantidad || 0);
      const precio = Number(r.precio_unitario || 0);

      const acc = map.get(pid) || { producto_id: pid, nombre, cantidad: 0, precio_unitario: precio, total: 0 };
      acc.cantidad += cant;
      acc.total += cant * precio;
      acc.precio_unitario = precio;
      map.set(pid, acc);
    }
    return Array.from(map.values());
  }

  // ---------- PEDIDOS (listados generales) ----------
  async listarProductosPendientes() {
    const { data, error } = await this.sb.supabase
      .from('pedidos')
      .select('id_pedido: id, fecha_hora, ...mesas(numero_de_mesa), pedido_detalle(id_detalle_pedido: id, cantidad, estado , ...productos(*, producto_foto(url, orden)))')
      .order('fecha_hora', { ascending: false });

    if (error) throw error;
    return (data);
  }

  async traerPedidos() {
    const { data, error } = await this.sb.supabase
      .from('pedidos')
      .select('*')
      .order('fecha_hora', { ascending: false });

    if (error) throw error;
    return (data);
  }

  async modificarPedido(pedido: Pedido) {
    const { data, error } = await this.sb.supabase
      .from('pedidos').update(pedido).eq('id', pedido.id);
    if (error) {
      console.log(error);
    } else {
      console.log('se intenta actualizar pedidoDetalle: ', pedido);
    }
    return { data, error };
  }

  /** Fallback visible para el cliente: prioriza Pendiente, luego Rechazado (para reintentar) */
  async obtenerPedidoVisibleParaCliente(mesaNumero: number, usuarioId: number): Promise<Pedido | null> {
    const pendiente = await this.obtenerPedidoPendientePorMesaNumero(mesaNumero, usuarioId);
    if (pendiente) return pendiente;

    const mesaId = await this.getMesaIdPorNumero(mesaNumero);
    if (!mesaId) return null;

    const visibles: (PedidoEstado | string)[] = [PedidoEstado.Rechazado as any];

    const { data, error } = await this.sb.supabase
      .from('pedidos')
      .select('*')
      .eq('mesa_id', mesaId)
      .eq('usuario_id', usuarioId)
      .in('estado', visibles as any)
      .order('fecha_hora', { ascending: false })
      .limit(1)
      .maybeSingle();

    if (error) throw error;
    return (data as Pedido) ?? null;
  }

  /** Último pedido para mesa+usuario, cualquier estado (útil para bloqueo rápido en cliente) */
  async obtenerUltimoPedidoPorMesaUsuario(mesaNumero: number, usuarioId: number): Promise<Pedido | null> {
    const mesaId = await this.getMesaIdPorNumero(mesaNumero);
    if (!mesaId) return null;

    const { data, error } = await this.sb.supabase
      .from('pedidos')
      .select('*')
      .eq('mesa_id', mesaId)
      .eq('usuario_id', usuarioId)
      .order('fecha_hora', { ascending: false })
      .limit(1)
      .maybeSingle();

    if (error) throw error;
    return (data as Pedido) ?? null;
  }

  // ---------- DESCUENTOS ----------
  /**
   * Convierte un porcentaje a MONTO y lo escribe en pedidos.descuento
   * (solo si actualmente está NULL). Luego recalcula totales.
   * Devuelve si se aplicó y el monto resultante.
   */

// ---------- DESCUENTOS ----------
/**
 * Guarda el PORCENTAJE (10/15/20) en pedidos.descuento, solo si está NULL.
 * Luego recalcula totales (que convierte % → monto para el cálculo).
 */
  async aplicarDescuentoPorcentaje(
    pedidoId: number,
    porcentaje: number
  ): Promise<{ aplicado: boolean; porcentaje: number | null }> {
    // leer si ya tenía % seteado
    const { data: ped, error: e0 } = await this.sb.supabase
      .from('pedidos')
      .select('descuento')
      .eq('id', pedidoId)
      .single();
    if (e0) throw e0;

    if (ped?.descuento != null) {
      return { aplicado: false, porcentaje: Number(ped.descuento) };
    }

    // escribir % solo si sigue NULL (evita carrera)
    const { data: upd, error: e1 } = await this.sb.supabase
      .from('pedidos')
      .update({ descuento: porcentaje })
      .eq('id', pedidoId)
      .is('descuento', null)
      .select('descuento')
      .maybeSingle();
    if (e1) throw e1;

    const aplicado = !!upd;
    const pct = aplicado ? Number(upd!.descuento) : Number(ped?.descuento ?? null);

    await this.recalcularTotales(pedidoId);
    return { aplicado, porcentaje: pct };
  }


  // ---------- REALTIME ----------
  /** Suscribe a cambios de un pedido específico y notifica por callback; devuelve función para desuscribir */
  subscribePedido(pedidoId: number, onChange: (p: Pedido) => void): () => void {
    const channel: RealtimeChannel = this.sb.supabase
      .channel(`pedidos:id=${pedidoId}`)
      .on(
        'postgres_changes',
        { event: 'UPDATE', schema: 'public', table: 'pedidos', filter: `id=eq.${pedidoId}` },
        (payload) => {
          const nuevo = payload.new as Pedido;
          try { onChange(nuevo); } catch (e) { console.error('[subscribePedido] onChange error:', e); }
        }
      )
      .subscribe();

    return () => {
      this.sb.supabase.removeChannel(channel);
    };
  }


    /////////////////////////////////////////////
   async verificarPedidoCompleto(pedidoId: number) {
      const { data: detalles, error } = await this.sb.supabase
        .from('pedido_detalle')
        .select('estado')
        .eq('pedido_id', pedidoId);

      if (error) throw error;

      const hay = Array.isArray(detalles) && detalles.length > 0;
      const todosListos = hay && detalles.every(d => d.estado === 'listo');
      const algunEnPrep = hay && detalles.some(d => d.estado === 'en_preparacion');
      const algunListo = hay && detalles.some(d => d.estado === 'listo');

      console.log("todos listos?? ", todosListos);
      console.log("algunEnPrep ", algunEnPrep);
      console.log("algunListo ", algunListo);
      

      let nuevoEstado: PedidoEstado =
        todosListos ? PedidoEstado.Listo :
        (algunListo ? PedidoEstado.EnPreparacion : PedidoEstado.Confirmado);

      console.log("nuevoEstado ", nuevoEstado);


      const { error: errUpd } = await this.sb.supabase
        .from('pedidos') 
        .update({ estado: nuevoEstado })
        .eq('id', pedidoId);

      if (errUpd) throw errUpd;

  
  }

  //  El mozo marca ENTREGADO
    async marcarEntregado(pedidoId: number) {
      const { error } = await this.sb.supabase
        .from('pedidos')
        .update({ estado: PedidoEstado.Entregado })
        .eq('id', pedidoId);
      if (error) throw error;

      
    }

    // El cliente confirma recepción (flag booleano)
    async confirmarRecepcionCliente(pedidoId: number) {
      const { error } = await this.sb.supabase
        .from('pedidos')
        .update({ estado: PedidoEstado.Recibido  }) 
        .eq('id', pedidoId);
      if (error) throw error;

      
    }



   
async solicitarCuenta(pedidoId: number) {
  
  return;
}

async obtenerCuenta(pedidoId: number): Promise<{
  items: Array<{ producto: string; cantidad: number; unitario: number; importe: number }>;
  total_sin_descuento: number;
  descuento_pct: number; 
  propina: number;
  total: number;
  mesa_numero: number | null; 
}> {
  const { data: det, error: e1 } = await this.sb.supabase
    .from('pedido_detalle')
    .select(`
      cantidad,
      precio_unitario,
      producto:producto_id ( nombre )
    `)
    .eq('pedido_id', pedidoId);
  if (e1) throw e1;

  const items = (det ?? []).map((r: any) => ({
    producto: r.producto?.nombre ?? '',
    cantidad: Number(r.cantidad),
    unitario: Number(r.precio_unitario),
    importe: Number(r.cantidad) * Number(r.precio_unitario),
  }));

  const subtotal = items.reduce((a, x) => a + x.importe, 0);

  const { data: ped, error: e2 } = await this.sb.supabase
    .from('pedidos')
    .select('propina, descuento, total_sin_descuento, total, mesas:mesa_id ( numero_de_mesa )')
    .eq('id', pedidoId)
    .single();
  if (e2) throw e2;

  const propina = Number(ped?.propina ?? 0);
  
  const descuento_pct = Math.max(0, Number(ped?.descuento ?? 0));
  const total_sin_desc = Number(ped?.total_sin_descuento ?? subtotal);

  const descuento_monto = Math.round(total_sin_desc * (descuento_pct / 100) * 100) / 100;
  const total = Math.max(0, total_sin_desc - descuento_monto + propina);

  const mesasRel = (ped as any)?.mesas; 
const mesaRaw = Array.isArray(mesasRel)
  ? mesasRel[0]?.numero_de_mesa
  : mesasRel?.numero_de_mesa;

const mesa_numero = Number.isFinite(Number(mesaRaw)) ? Number(mesaRaw) : null;


  return { 
    items, 
    total_sin_descuento: total_sin_desc, 
    descuento_pct, propina,
    total, mesa_numero: Number.isFinite(mesa_numero) ? mesa_numero : null, };
}


// propina
async setPropina(pedidoId: number, propina: number) {
  // recalcular total = total_sin_descuento - descuento + propina
  const { data: p, error: e1 } = await this.sb.supabase
    .from('pedidos')
    .select('total_sin_descuento, descuento')
    .eq('id', pedidoId)
    .single();
  if (e1) throw e1;

  const total_sin_desc = Number(p?.total_sin_descuento ?? 0);
  const desc = Number(p?.descuento ?? 0);
  const total = total_sin_desc - desc + propina;

  const { error: e2 } = await this.sb.supabase
    .from('pedidos')
    .update({ propina, total })
    .eq('id', pedidoId);
  if (e2) throw e2;
}

// pago simulado → pendiente de confirmación del mozo
async marcarPagoPendienteDeConfirmacion(pedidoId: number) {
  
  const { error } = await this.sb.supabase
    .from('pedidos')
    .update({ estado: PedidoEstado.PagoPendiente })
    .eq('id', pedidoId);
  if (error) throw error; 
}


async confirmarPagoYLiberarMesa(pedidoId: number, mesaId: number) {
  // 1) cerrar 
  const { error: e1 } = await this.sb.supabase
    .from('pedidos')
    .update({
      estado: PedidoEstado.Finalizado,
   
    })
    .eq('id', pedidoId);
  if (e1) throw e1;

  // 2) liberar mesa
  const { error: e2 } = await this.sb.supabase
    .from('mesas')
    .update({ estado: 'disponible', usuario_asignado_id: null })
    .eq('id', mesaId);
  if (e2) throw e2;

}


  async obtenerDetallePedido(pedidoId: number): Promise<DetalleItem[]> {
    const { data, error } = await this.sb.supabase
      .from('pedido_detalle') 
      .select(`
        id,
        producto_id,
        cantidad,
        precio_unitario,
        subtotal,
        productos:producto_id ( nombre )   -- 👈 LEFT join (no "inner")
      `)
      .eq('pedido_id', pedidoId)
      .order('id', { ascending: true });

    if (error) throw error;

    return (data ?? []).map((r: any) => ({
      id: r.id,
      producto_id: r.producto_id,
      producto_nombre: r.productos?.nombre ?? 'Producto',
      cantidad: Number(r.cantidad),
      precio_unitario: Number(r.precio_unitario),
      subtotal: Number(r.subtotal),
    }));
  }

  // ======== REALTIME (lista completa con filtro por estado) =========
  /**
   * Suscribe a ANY cambio en 'pedidos' y notifica al caller.
   * Devuelve una función para desuscribirse.
   */
  subscribePedidosLista(
    estado: PedidoEstado | 'todos',
    onChange: (ev: { type: 'INSERT' | 'UPDATE' | 'DELETE'; row: Pedido; old?: Pedido }) => void,
    opts?: { soloConMesa?: boolean }   
  ): () => void {
    const channel: RealtimeChannel = this.sb.supabase
      .channel(`rt-pedidos-${opts?.soloConMesa ? 'conMesa' : 'todos'}`)
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'pedidos' },
        (payload: any) => {
          const type = payload.eventType as 'INSERT' | 'UPDATE' | 'DELETE';
          const row: Pedido = type === 'DELETE' ? payload.old : payload.new;
          const oldRow: Pedido | undefined = type === 'UPDATE' ? payload.old : undefined;

          // 👇 Si pedimos “soloConMesa”, ignorar filas sin mesa
          if (opts?.soloConMesa && (row?.mesa_id == null)) return;

          // Respeta filtro por estado si se usa
          if (estado !== 'todos') {
            const e = (row?.estado ?? oldRow?.estado);
            if (e !== estado) return;
          }

          try { onChange({ type, row, old: oldRow }); } catch (e) { console.error(e); }
        }
      )
      .subscribe();

    return () => this.sb.supabase.removeChannel(channel);
  }

  /**
   * Suscribe al DETALLE de un pedido mientras su panel está abierto.
   */
  subscribeDetallePedido(
    pedidoId: number,
    onAnyChange: () => void
  ): () => void {
    const channel: RealtimeChannel = this.sb.supabase
      .channel(`rt-pedido-detalle-${pedidoId}`)
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'pedido_detalle', filter: `pedido_id=eq.${pedidoId}` },
        () => { try { onAnyChange(); } catch (e) { console.error(e); } }
      )
      .subscribe();

    return () => this.sb.supabase.removeChannel(channel);
  }

  /**
   * (Opcional) helper por si querés escuchar SOLO updates de un pedido puntual (ya tenías algo similar).
   */
  subscribePedidoEstado(
    pedidoId: number,
    onUpdate: (p: Pedido) => void
  ): () => void {
    const channel: RealtimeChannel = this.sb.supabase
      .channel(`rt-pedido-${pedidoId}`)
      .on(
        'postgres_changes',
        { event: 'UPDATE', schema: 'public', table: 'pedidos', filter: `id=eq.${pedidoId}` },
        (payload) => { try { onUpdate(payload.new as Pedido); } catch (e) { console.error(e); } }
      )
      .subscribe();

    return () => this.sb.supabase.removeChannel(channel);
  }

  // ===== Delivery: obtener pedido editable del usuario =====
  async obtenerPedidoVisibleDelivery(usuarioId: number): Promise<Pedido | null> {
    const supa = this.sb.supabase;
    const { data, error } = await supa
      .from('pedidos')
      .select('*')
      .eq('usuario_id', usuarioId)
      .is('mesa_id', null)                 // sin mesa
      .eq('tipo_pedido', 'delivery')      
      .in('estado', ['pendiente', 'rechazado'])
      .order('fecha_hora', { ascending: false })
      .limit(1)
      .maybeSingle();

    if (error) throw error;
    return (data as Pedido) ?? null;
  }

  // ===== Delivery: crear (o reutilizar) pedido pendiente =====
  async getOrCreatePedidoDeliveryPendiente(params: {
    usuarioId: number;
    direccion_texto?: string | null;
    lat?: number | null;
    lng?: number | null;
    notas_cliente?: string | null;
  }): Promise<Pedido> {
    const { usuarioId, direccion_texto = null, lat = null, lng = null, notas_cliente = null } = params;

    // 1) Reutilizar si ya hay uno editable
    const existente = await this.obtenerPedidoVisibleDelivery(usuarioId);
    if (existente) return existente;

    // 2) Crear nuevo pedido delivery
    const supa = this.sb.supabase;
    const { data, error } = await supa
      .from('pedidos')
      .insert([{
        usuario_id: usuarioId,
        mesa_id: null,                    // sin mesa
        tipo_pedido: 'delivery',          
        estado: 'pendiente',
        total_sin_descuento: 0,
        total: 0,
        propina: null,
        descuento: null,
        direccion_texto,
        lat,
        lng,
        notas_cliente,
      }])
      .select('*')
      .single();

    if (error) throw error;
    return data as Pedido;
  }

  async actualizarDireccionEntrega(
    pedidoId: number,
    data: { direccion_texto: string | null; lat: number | null; lng: number | null; }
  ) {
    const { error } = await this.sb.supabase
      .from('pedidos')
      .update({
        direccion_texto: data.direccion_texto,
        lat: data.lat,
        lng: data.lng
      })
      .eq('id', pedidoId);

    if (error) throw error;
  }


  async actualizarNotasCliente(pedidoId: number, notas: string) {
    // Si tenés el usuario actual acá, podés reforzar con .eq('usuario_id', usuarioId)
    const { data, error } = await this.sb.supabase
      .from('pedidos')
      .update({ notas_cliente: notas })
      .eq('id', pedidoId)
      .in('estado', ['pendiente', 'rechazado']) // evita updates fuera de ventana
      .select('id, notas_cliente')
      .single();

    if (error) throw error;
    return data;
  }



}
