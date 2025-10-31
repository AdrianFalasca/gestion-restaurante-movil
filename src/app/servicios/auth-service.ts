import { inject, Injectable } from '@angular/core';
import { SupabaseService } from './supabase-service';
import { Router } from '@angular/router';
import { AuthError, User } from '@supabase/supabase-js';
import Swal from 'sweetalert2';
import { UsuarioService } from './usuario-service';
import { Usuario } from '../interfaces/interfaces';

//Acceso rápido
import { ACCESOS_RAPIDOS, AccesoRapido } from '../config/accesos-rapidos';
import { Rol } from '../enums/enums';
import { ToastService } from './toast-service';


@Injectable({
  providedIn: 'root'
})
export class AuthService {

  supabaseService = inject(SupabaseService);
  usuarioService = inject(UsuarioService);
  toastService = inject(ToastService);

  router = inject(Router);
  usuarioActual: Usuario | null = null;
  nombre: string = "";

  constructor() {
    //saber si el usuario esta logueado o no
    this.supabaseService.supabase.auth.onAuthStateChange((event, session) => {
      console.log(event, session);
      if (event === 'SIGNED_IN') {
        console.log('User signed in:', session!.user);
        this.toastService.runToast('User signed:  ' + session?.user.email + " (|) " + session?.user.user_metadata['full_name']);
        // Redirect to authenticated area
      } else if (event === 'SIGNED_OUT') {
        console.log('User signed out');
        this.toastService.runToast('User signed out');
        // Redirect to login
      }

      if (session === null) { //si cierra sesion o no la hay
        this.usuarioActual = null;
        // this.router.navigateByUrl("/login");
      } else { //si inicia sesion
        // this.usuarioActual = session.user;
        console.log("inicio sesion! (constructor)");
        this.usuarioService.cargarUsuarioMail(session.user.email!).then(({ data, error }) => {
          console.log("cargarUsuarioMail");
          if (data && !error) {
            this.usuarioActual = (data![0]) as Usuario;
          }
        });
      }
      // this.router.navigateByUrl("/home");
    });
  }

  //crear cuenta
  async crearCuenta(correo: string, contraseña: string) {
    const { data, error } = await this.supabaseService.supabase.auth.admin.createUser({
      email: correo,
      password: contraseña,
      email_confirm: true, // si querés saltear confirmación de correo
    });
    console.log("aunth, crear cuenta:", data, "error :", error, "status:  ", error?.status);
    return { data, error };
  }

  //iniciar sesión
  async iniciarSesion(correo: string, contraseña: string) {
    try {
      const { data, error } = await this.supabaseService.supabase.auth.signInWithPassword({
        email: correo,
        password: contraseña
      });
      console.log("aunth, iniciar sesion:", data, error);
      if (error) throw error;
      this.nombre = correo.split('@')[0];
      this.usuarioService.cargarUsuarioMail(data.user?.email!).then(({ data, error }) => {
        if (!error && data!.length > 0) {
          console.log("inicio sesion!");
          // this.usuarioService.cargarIngreso((data![0] as Usuario).id_usuario!);
        }
      });
      return { data, error };
    } catch (er: any) {
      let error = "";

      if (er) {
        er = er as AuthError;
        console.log("er.message ", er?.message);
        switch (er?.message) {
          case "Invalid login credentials":
            error = "Email o contraseña incorrectos";
            break;
          case "Email not confirmed":
            error = "Debés confirmar tu correo antes de iniciar sesión.";
            break;
          case "User not found":
            error = "El usuario no existe";
            break;
          case "Email is not registered":
            error = "El email no está registrado";
            break;
          case "Email is already registered":
            error = "El email ya fue usado";
            break;
          default:
            error = "🔄 Error desconocido. Error Status: " + er?.message;
        }
      }
      console.log("Error", error);
      return { error }
    }
  }


  //iniciar sesión anonimo
  async iniciarSesionAnonimo(nombre: string) {
    const { data, error } = await this.supabaseService.supabase.auth.signInAnonymously();
    console.log("aunth, crear cuenta:", data, "error :", error, "status:  ", error?.status);
    return { data, error };
  }

  // async registrarUsuarioAnonimo(usuarioAnonimo: Usuario): Promise<void> {
  //   try {
  //     // Generamos email y contraseña aleatoria
  //     const randomId = Math.floor(Math.random() * 1000000);
  //     const email = `anon${randomId}@anon.com`;
  //     const password = `anon${randomId}`;

  //     const { data, error } = await this.supabase.auth.signUp({
  //       email,
  //       password,
  //     });

  //     if (error || !data.user) {
  //       throw new Error(
  //         'auth-error: ' +
  //         (error?.message || 'No se pudo crear el usuario anónimo.')
  //       );
  //     }



  //cerrar cesión
  async cerrarSesion() {
    const { error } = await this.supabaseService.supabase.auth.signOut()
    console.log("aunth, cerrar sesion:", error);
    this.router.navigate(["home"]);
  }

  async traerUsuarioActual() {
    let mailUsuariOActual = this.usuarioActual?.mail;
    return (await this.usuarioService.traerUsuarioMail(mailUsuariOActual!)).data![0];
  }

  //Acceso rápido
  getAccesosRapidos(): AccesoRapido[] {
    return ACCESOS_RAPIDOS.filter(a => !a.hidden);
  }

  async loginRapido(a: AccesoRapido): Promise<{ user: Usuario | null; error?: string }> {
    try {
      if (a.email && a.password) {
        const res: any = await this.iniciarSesion(a.email, a.password);
        if (res?.error) {

          const msg = typeof res.error === 'string' ? res.error : (res.error.message ?? 'Error de login');
          return { user: null, error: msg };
        }

        return { user: null };
      }


      const userAnon: Usuario = {
        auth_user_id: 'anon',
        rol: Rol.ClienteAnonimo,
        activo: true,
        aprobado: true,
      };
      return { user: userAnon };
    } catch (e: any) {
      return { user: null, error: e?.message ?? 'Error de login rápido' };
    }
  }


}
