import { Rol } from 'src/app/enums/enums';

/**
 * Devuelve la clave de rol en formato string minúscula, consistente con la DB.
 * Ajustá los case según tus enums reales.
 */
export function rolKey(rol: Rol | string | null | undefined): string | null {
  if (rol == null) return null;

  if (typeof rol === 'string') {
    return rol.toLowerCase();
  }

  switch (rol as Rol) {
    case Rol.Duenio:             return 'duenio';
    case Rol.Supervisor:         return 'supervisor';
    case Rol.Mozo:               return 'mozo';
    case Rol.ClienteRegistrado:  return 'cliente_registrado';
    case Rol.Bartender:          return 'bartender';
    case Rol.Cocinero:           return 'cocinero';
    case Rol.Maitre:             return 'maitre';  
    case Rol.ClienteAnonimo:     return 'cliente_anonimo'; 

    default:
      return String(rol).toLowerCase();
  }
}
