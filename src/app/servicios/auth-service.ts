import { inject, Injectable } from '@angular/core';
import { SupabaseService } from './supabase-service';
import { Router } from '@angular/router';
import { AuthError, User } from '@supabase/supabase-js';
import Swal from 'sweetalert2';
import { UsuarioService } from './usuario-service';
import { Usuario } from '../interfaces/interfaces';
import { SocialLogin } from '@capgo/capacitor-social-login';


//Acceso rápido
import { ACCESOS_RAPIDOS, AccesoRapido } from '../config/accesos-rapidos';
import { Rol } from '../enums/enums';
import { ToastService } from './toast-service';




// Tokens service + helper
import { PushService } from 'src/app/servicios/push-service';
// import { SocialLoginService } from './social-login-service';


@Injectable({
  providedIn: 'root'
})
export class AuthService {

  supabaseService = inject(SupabaseService);
  usuarioService = inject(UsuarioService);
  toastService = inject(ToastService);

  private push = inject(PushService);   //  agregado

  router = inject(Router);
  // socialLoginService = inject(SocialLoginService);
  usuarioActual: Usuario | null = null;
  nombre: string = "";

  accessToken: any = null;
  refresh_Access_token: any = null;
  loginResponse: any = null;
  supUser: any = null;
  supSession: any = null;
  supResponse: any = null;

  constructor() {
    //saber si el usuario esta logueado o no
    this.supabaseService.supabase.auth.onAuthStateChange((event, session) => {
      console.log(event, session);
      if (event === 'SIGNED_IN') {
        console.log('User signed in:', session!.user);
        // this.toastService.runToast('User signed:  ' + session?.user.email + " | " + session?.user.user_metadata['full_name']);
        // Redirect to authenticated area
      } else if (event === 'SIGNED_OUT') {
        console.log('User signed out');
        this.toastService.runToast('sesion cerrada');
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
    try {
      const { error } = await this.supabaseService.supabase.auth.signOut()
      await this.SocialSignOut();
      // console.log("aunth, cerrar sesion:", error);
      this.router.navigate(["login"]);
    } catch (error) {
      console.error('no se pudo cerrar sesion, ', error);
      this.toastService.runToast('No se pudo cerrar sesion, ' + error, "danger", 6000);
    }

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


  async comenzarLogueoYPushToken(usuarioEntrante: Usuario, provider: string = "", idToken: string = "") {
    let dataSupa = null;
    let errorSupa = null;
    if (provider == "" && idToken == "") {
      const { data, error } = await this.iniciarSesion(usuarioEntrante.mail!, usuarioEntrante.contrasenia!);
      dataSupa = data;
      errorSupa = error;
    } else {
      const { data, error } = await this.supabaseService.supabase.auth.signInWithIdToken({
        provider: provider,
        token: idToken,
      });
      dataSupa = data;
      errorSupa = error;
    }

    if (dataSupa) {
      // this.errorSignal.set(null);

      console.log('[DEBUG] Llamando guardarPushToken con rol=', usuarioEntrante.rol);
      await this.push.guardarPushToken(usuarioEntrante.rol, usuarioEntrante.id).catch(e => {
        console.error('[DEBUG] ERROR guardarPushToken:', e);
      });
      this.push.ensureListeners();
      await this.router.navigate(['home']);
    } else {
      if (errorSupa instanceof AuthError) {
        console.error(`Error de autenticación: ${errorSupa.message} (código: ${errorSupa.code})`);
        throw new Error(errorSupa.message);
      } else
        if (errorSupa) {
          console.error('[DEBUG] Error auth:', errorSupa ?? 'desconocido');
          throw new Error(errorSupa);
        } else {
          console.error('[DEBUG] Error auth:', errorSupa ?? 'desconocido');
        }
    }
    return { dataSupa, errorSupa }
  }

  async initializeSocialLogin() {
    await SocialLogin.initialize({
      google: {
        webClientId: '409460312772-qjo16h3gg6nqo0kmqfjb85ke7ditd6pp.apps.googleusercontent.com',
      },
    });
  }

  /** 🔹 GOOGLE */
  async signInWithGoogle() {
    try {
      const respuesta = await SocialLogin.login({
        provider: 'google',
        options: {
          scopes: ['email', 'profile'],
        }
      });

      this.accessToken = (respuesta as any);
      this.loginResponse = JSON.stringify(this.accessToken, null, 2);
      this.refresh_Access_token = this.accessToken.result.idToken;

      if (!this.accessToken) {
        throw new Error('No se pudo obtener el accessToken de Google');
      }
      console.log("this.accessToken ", this.accessToken);
      // this.toastService.runToast("email: " + this.accessToken.result.profile.email);
      const retorno = await this.usuarioService.traerUsuarioMail(this.accessToken.result.profile.email);

      if (retorno.error == null && retorno.data.length > 0) {
        const usuarioEntrante = retorno.data[0] as Usuario;
        if (usuarioEntrante.nombre == "" || usuarioEntrante.apellido == "") {
          usuarioEntrante.nombre = this.accessToken.result.profile.givenName;
          usuarioEntrante.apellido = this.accessToken.result.profile.familyName;
          usuarioEntrante.foto_url = this.accessToken.result.profile.imageUrl
          this.usuarioService.modificarUsuario(usuarioEntrante);
        }
        console.log('----usuario: ', retorno);
        if (usuarioEntrante.rol == Rol.ClienteRegistrado) {
          if (usuarioEntrante.activo) {
            if (usuarioEntrante.aprobado) {
              const { dataSupa, errorSupa } = await this.comenzarLogueoYPushToken(usuarioEntrante, "google", this.accessToken.result.idToken);
              this.supUser = dataSupa!.user;
              this.supSession = dataSupa!.session;
              this.supResponse = JSON.stringify(dataSupa, null, 2);
              console.log('SIGN google: accessToken.result.idToken: ', this.accessToken.result.idToken);
              if (errorSupa) throw errorSupa;
              return dataSupa;

            } else {
              throw new Error("El usuario se encuentra rechazado.");
            }
          } else {
            throw new Error("El usuario esta en estado pendiente de aprobacion.");
          }
        } else { //si no es usuario registrado
          const { dataSupa, errorSupa } = await this.comenzarLogueoYPushToken(usuarioEntrante, "google", this.accessToken.result.idToken);
          this.supUser = dataSupa!.user;
          this.supSession = dataSupa!.session;
          this.supResponse = JSON.stringify(dataSupa, null, 2);
          console.log('SIGN google: accessToken.result.idToken: ', this.accessToken.result.idToken);
          if (errorSupa) throw errorSupa;
          return dataSupa;
        }
      } else {
        console.warn('[DEBUG] No se encontró el usuario');
        throw new Error("El usuario no se encuestra registrado.");
      }

      // // 🔹 Iniciar sesión en Supabase con el token (crea la cuenta en supabase con el mail)
      // const { data, error } = await this.supabaseService.supabase.auth.signInWithIdToken({
      //   provider: 'google',
      //   token: accessToken.result.idToken,
      //   // nonce: undefined, // 👈 evita conflicto de nonces
      // });

    } catch (error) {
      console.error('Google sign-in error:', error);
      let mensaje = 'Error desconocido';

      if (error instanceof Error) {
        mensaje = error.message;
      } else if (typeof error === 'string') {
        mensaje = error;
      }

      if (mensaje.includes('Passed nonce')) {
        mensaje = 'El inicio de sesion con google solamente funciona en android, no en aplicacion de navegador.';
      }

      throw new Error(mensaje);;
    }
  }


  /** 🔹 CERRAR SESIÓN SOCIAL*/
  async SocialSignOut() {
    this.refresh_Access_token = undefined;
    this.loginResponse = undefined;
    this.supUser = undefined;
    this.supSession = undefined;
    this.supResponse = undefined;
    await SocialLogin.logout({ provider: 'google' }).
      then(() => console.log('Signed Out')).
      catch((e: any) => { console.log('Signed Out'); });
  }

  /** 🔹 OBTENER USUARIO ACTUAL */
  getCurrentUser() {
    return this.supabaseService.supabase.auth.getUser();
  }

  /** 🔹 ESCUCHAR CAMBIOS DE SESIÓN */
  // onAuthStateChange(callback: (event: string, session: any) => void) {
  //   return this.supabaseService.supabase.auth.onAuthStateChange(callback);
  // }
}
