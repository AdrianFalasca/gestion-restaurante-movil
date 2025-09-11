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

