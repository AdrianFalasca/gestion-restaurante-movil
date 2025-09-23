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