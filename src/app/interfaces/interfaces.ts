import {Rol} from "../enums/enums";

export interface Usuario {
    id?: number;
    auth_user_id?: string;
    nombre?: string;
    apellido?: string;
    contrasenia?: string;
    mail?: string;
    documento?: string;
    rol?: Rol;
    foto_url?: string;
    activo?: boolean;
    aprobado?: boolean;
    player_id?: string;
    created_at?: Date;
}

export interface TipoProducto {
  id: number;
  nombre: string;
  //descripcion?: string;
}

export interface Producto {
  id?: number;
  id_tipo_producto: number;
  nombre: string;
  descripcion: string;
  tiempo_prep_min: number;
  precio: number;
}

export interface ProductoFoto {
  id?: number;
  id_producto: number;
  url: string;
  orden: number;
}


