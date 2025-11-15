import { inject, Injectable } from '@angular/core';
import { SupabaseService } from './supabase-service';
import { Usuario } from '../interfaces/interfaces';
import { Rol } from '../enums/enums';

@Injectable({
  providedIn: 'root'
})
export class UsuarioService {
  db = inject(SupabaseService)

  usuarioActual: Usuario | null = null;

  async cargarUsuarioMail(mail: string) {
    const { data, error } = await this.traerUsuarioMail(mail);
    
    if (error) {
      console.log(error)
    }
    this.usuarioActual = (data![0]) as Usuario;
    console.log("Usuario actual:", this.usuarioActual);
    return { data, error };
  }

  async cargarUsuarioAnonimo(id: string) {
    const { data, error } = await this.traerUsuarioId(id);
    if (error) {
      console.log(error)
    }
    this.usuarioActual = (data![0]) as Usuario;
    console.log("Usuario anonimo actual:", this.usuarioActual);
    return { data, error };
  }

  async traerUsuarioMail(mail: string) {
    return await this.db.supabase.from("usuarios").select("*").eq("mail", mail);
  }

  async traerUsuarioId(id: string) {
    return await this.db.supabase.from("usuarios").select("*").eq("mail", id);
  }


  async cargarUsuario(usuario: Usuario) {
    return await this.db.supabase.from("usuarios").insert(usuario).select("*").then(({ data, error }) => {
      if (error == null) {
        if (data && data.length > 0) {
          //hace que cuando un duenio o supervisor crea un nuevo usuario, este automaticamente inicia sesion
          // this.usuarioActual = data![0];
        }
      } else {
        console.log('cargarUsuario error!!!');
      }
      console.log(' Carga: this.usuarioActual', this.usuarioActual);
      return { data, error };
    });
  }

    async traerClientes() {
    const {data, error} = await this.db.supabase.from("usuarios").select("*").eq("rol", Rol.ClienteRegistrado).order("id");
    return { data, error };
  }

    async modificarUsuario(usuario: Usuario) {
    const { data, error, count, status, statusText } = await this.db.supabase.from("usuarios").update(usuario).eq("id", usuario.id);
    console.log("modificar", data, error, count, status, statusText);
    return {data, error, count, status, statusText}
  }

    /** Nuevo: traer un usuario puntual por su ID */
    async traerUsuarioPorId(id: string) {
      const { data, error } = await this.db.supabase
        .from("usuarios")
        .select("id, nombre, mail")
        .eq("id", id);
      if (error) throw error;
      return data?.[0] ?? null;
    }

    /** Nuevo: traer varios usuarios en batch por ID */
    async traerUsuariosPorIds(ids: string[]): Promise<Array<{ id: string; nombre?: string; email?: string }>> {
      if (!ids.length) return [];
      const { data, error } = await this.db.supabase
        .from("usuarios")
        .select("id, nombre, apellido, mail")
        .in("id", ids);
      if (error) throw error;
      return (data ?? []).map((u: any) => ({
        id: u.id,
        nombre: u.nombre ?? undefined,
        apellido: u.apellido ?? undefined,
        email: u.mail ?? undefined,
      }));
    }

    async traerTipoUsuario(id: string) {
      const { data, error } = await this.db.supabase
        .from("usuarios")
        .select("rol")
        .eq("id", id);
      if (error) throw error;
      return data?.[0] ?? null;
    }

    /** Obtiene el rol actual del usuario (de memoria o desde DB) */
    async getRolActual(): Promise<Rol | null> {
      if (this.usuarioActual?.rol) return this.usuarioActual.rol as Rol;
      if (this.usuarioActual?.id) {
        const row = await this.traerTipoUsuario(String(this.usuarioActual.id));
        return (row?.rol as Rol) ?? null;
      }
      return null;
    }

    /** True si el usuario actual es cliente registrado */
    async esClienteRegistrado(): Promise<boolean> {
      const rol = await this.getRolActual();
      return rol === (Rol.ClienteRegistrado as Rol) || rol === ('cliente_registrado' as any);
    }

    /** True si el usuario actual es cliente anónimo */
    async esClienteAnonimo(): Promise<boolean> {
      const rol = await this.getRolActual();
      return rol === (Rol.ClienteAnonimo as Rol) || rol === ('cliente_anonimo' as any);
    }

    /** Obtiene un usuario puntual por su ID (nombre, apellido y mail) */
  async obtenerUsuarioPorId(id: string) {
    try {
      const { data, error } = await this.db.supabase
        .from("usuarios")
        .select("id, nombre, apellido, mail")
        .eq("id", id)
        .maybeSingle();

      if (error) throw error;
      return data
        ? {
            id: data.id,
            nombre: data.nombre ?? null,
            apellido: data.apellido ?? null,
            mail: data.mail ?? null,
          }
        : null;
    } catch (err) {
      console.error("[UsuarioService] Error al obtener usuario por ID:", err);
      return null;
    }
  }

 async obtenerTipoPorId(id: string) {
    try {
      const { data, error } = await this.db.supabase
        .from("usuarios")
        .select("rol")
        .eq("id", id)
        .maybeSingle();

      if (error) throw error;
      return data ? data.rol : null;
    } catch (err) {
      console.error("[UsuarioService] Error al obtener tipo por ID:", err);
      return null;
    }
  }

  async obtenerMailPorId(id: string) {
    try {
      const { data, error } = await this.db.supabase
        .from("usuarios")
        .select("mail")
        .eq("id", id)
        .maybeSingle();

      if (error) throw error;
      return data ? data.mail : null;
    } catch (err) {
      console.error("[UsuarioService] Error al obtener mail por ID:", err);
      return null;
    }
  }


}



