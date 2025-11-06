export enum Rol {
    Duenio = "duenio",
    Supervisor = "supervisor",
    Maitre = "maitre",
    Mozo = "mozo",
    Cocinero = "cocinero",
    Bartender = "bartender",
    ClienteRegistrado = "cliente_registrado",
    ClienteAnonimo = "cliente_anonimo",
    Delivery = 'delivery', 

}

// (opcional) alias para no romper imports antiguos que usaban EstadoPedido
export type EstadoPedido = PedidoEstado;

export enum PedidoEstado {
  Pendiente = "pendiente",            // se crea así por default en DB
  Solicitado = "solicitado",          // cliente confirma/envía
  Rechazado = "rechazado",            // mozo lo devuelve
  Confirmado = "confirmado",          // mozo acepta y deriva
  EnPreparacion = "en_preparacion",   // cocina/bar lo están elaborando
  Listo = "listo",                    // cocina/bar terminaron, esperando entrega
  Entregado = "entregado",            // mozo lo llevó a la mesa
  EntregadoARepartidor = "entregado_a_repartidor",
  Repartidor = "repartidor",          //  nuevo estado (Delivery) en camino al domicilio
  Recibido = 'recibido',                // cliente lo recibe
  PagoPendiente = 'pago_pendiente',     // cliente pide pagar cuenta   
  Finalizado = "finalizado"           // cuenta pagada y mesa liberada
}

// Estados de ítems del detalle (pueden quedarse como string union)
export type EstadoItem   = 'pendiente' | 'en_preparacion' | 'listo' | 'cancelado';

/** (Opcional) Lista de roles utiles para selects / checks rápidos */
export const ROLES_ALL: Rol[] = [
  Rol.Duenio,
  Rol.Supervisor,
  Rol.Maitre,
  Rol.Mozo,
  Rol.Cocinero,
  Rol.Bartender,
  Rol.ClienteRegistrado,
  Rol.ClienteAnonimo,
];