export enum Rol {
    Duenio = "duenio",
    Supervisor = "supervisor",
    Maitre = "maitre",
    Mozo = "mozo",
    Cocinero = "cocinero",
    Bartender = "bartender",
    ClienteRegistrado = "cliente_registrado",
    ClienteAnonimo = "cliente_anonimo",
}

// domingo minuscula ?
// ¿Qué comes, que adivinas?

export enum DiaSemana {
    Domingo = "domingo",
    Lunes = "lunes",
    Martes = "martes",
    Miercoles = "miercoles",
    Jueves = "jueves",
    Viernes = "viernes",
    Sabado = "sabado"
}


export enum PedidoEstado {
  Pendiente = "pendiente",            // se crea así por default en DB
  Solicitado = "solicitado",          // cliente confirma/envía
  Rechazado = "rechazado",            // mozo lo devuelve
  Confirmado = "confirmado",          // mozo acepta y deriva
  EnPreparacion = "en_preparacion",   // cocina/bar lo están elaborando
  Listo = "listo",                    // cocina/bar terminaron, esperando entrega
  Entregado = "entregado",            // mozo lo llevó a la mesa
  Finalizado = "finalizado"           // cuenta pagada y mesa liberada
}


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