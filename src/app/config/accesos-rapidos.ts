import { Rol } from '../enums/enums';

export interface AccesoRapido {
  role: Rol;
  label: string;
  email?: string;
  password?: string;
  preset?: Record<string, any>;
  hidden?: boolean;
}

export const ACCESOS_RAPIDOS: AccesoRapido[] = [
  { role: Rol.Duenio,             label: 'Dueño',              email: 'duenio@demo.com',    password: '123456' },
  { role: Rol.Supervisor,         label: 'Supervisor',         email: 'supervisor@demo.com',password: '123456' },
  { role: Rol.Maitre,             label: 'Maître',             email: 'maitre@demo.com',    password: '123456' },
  { role: Rol.Mozo,               label: 'Mozo',               email: 'mozo@demo.com',      password: '123456' },
  { role: Rol.Cocinero,           label: 'Cocinero',           email: 'cocinero@demo.com',  password: '123456' },
  { role: Rol.Bartender,          label: 'Bartender',          email: 'bartender@demo.com', password: '123456' },
  { role: Rol.ClienteRegistrado,  label: 'Cliente Registrado', email: 'fernandojose595@gmail.com',   password: '123456' },
  { role: Rol.Delivery,  label: 'Repartidor', email: 'delivery@saosa.com',   password: '123123' },
  // { role: Rol.ClienteRegistrado,  label: 'Cliente Registrado', email: 'cliente@demo.com',   password: '123456' },
  // { role: Rol.ClienteAnonimo,     label: 'Cliente Anónimo',    email: '',   password: '' },
];
