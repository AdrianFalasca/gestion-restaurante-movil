import {EstadoItem, PedidoEstado, Rol} from "../enums/enums";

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

export interface Producto {
  id?: number;
  nombre: string;
  descripcion: string;
  tiempo_prep_min: number;
  precio: number;
  tipo: 'plato' | 'bebida';
}

export interface ProductoFoto {
  id?: number;
  id_producto: number;
  url: string;
  orden: number;
}

export interface ProductoFoto {
  id?: number;
  id_producto: number;
  url: string;
  orden: number;
}

export interface Pedido {
  id: number;
  mesa_id: number | null;
  usuario_id: number | null;
  estado: PedidoEstado;             // ← enum unificado
  total_sin_descuento: number;
  propina: number | null;
  descuento: number | null;
  total: number;
  fecha_hora: string; // timestamptz  
  cliente_recibio: boolean; // flag para escanear luego de confirmar la recepcion de pedido por parte del cliente
  pago_pendiente_confirmacion: boolean
}

export interface PedidoDetalle {
  id: number;
  pedido_id: number;
  producto_id: number;
  cantidad: number;
  precio_unitario: number;
  subtotal: number;
  estado: EstadoItem;
}



