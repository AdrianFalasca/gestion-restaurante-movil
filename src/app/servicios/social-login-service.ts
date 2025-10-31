import {Injectable } from '@angular/core';
// import { SocialLogin } from '@capgo/capacitor-social-login';
// import { environment } from 'src/environments/environment';
// import { AuthService } from './auth-service';
// import { Usuario } from 'src/app/interfaces/interfaces';
// import { UsuarioService } from './usuario-service';
// import { Rol } from '../enums/enums';
// import { ToastService } from './toast-service';
// import { SupabaseService } from './supabase-service';


@Injectable({
  providedIn: 'root'
})
export class SocialLoginService {
  // authService = inject(AuthService);
//   usuario = inject(UsuarioService);
//   toastService = inject(ToastService);

//   private supabaseService = inject(SupabaseService);
//   private db = this.supabaseService.supabase;

//   // supabaseService = this.authService.supabaseService;

//   accessToken: any = null;
//   refresh_Access_token: any = null;
//   loginResponse: any = null;
//   supUser: any = null;
//   supSession: any = null;
//   supResponse: any = null;


//   async initializeSocialLogin() {
//     await SocialLogin.initialize({
//       google: {
//         webClientId: '409460312772-qjo16h3gg6nqo0kmqfjb85ke7ditd6pp.apps.googleusercontent.com',
//       },
//     });
//   }

//   /** 🔹 GOOGLE */
//   async signInWithGoogle() {
//     try {
//       const respuesta = await SocialLogin.login({
//         provider: 'google',
//         options: {
//           scopes: ['email', 'profile'],
//         }
//       });

//       const accessToken = (respuesta as any);
//       this.loginResponse = JSON.stringify(accessToken.result, null, 2);
//       this.refresh_Access_token = accessToken.result.idToken;

//       if (!accessToken) {
//         throw new Error('No se pudo obtener el accessToken de Google');
//       }

//       this.toastService.runToast("email: " + this.accessToken.profile.email);
//       const retorno = await this.usuario.traerUsuarioMail(this.accessToken.profile.email);

//       if (retorno.error == null && retorno.data.length > 0) {
//         const usuarioEntrante = retorno.data[0] as Usuario;
//         if (usuarioEntrante.nombre == "" || usuarioEntrante.apellido == "") {
//           usuarioEntrante.nombre = this.accessToken.profile.givenName;
//           usuarioEntrante.apellido = this.accessToken.profile.familyName;
//           usuarioEntrante.foto_url = this.accessToken.profile.imageUrl
//           this.usuario.modificarUsuario(usuarioEntrante);
//         }
//         console.log('----usuario: ', retorno);
//         if (usuarioEntrante.rol == Rol.ClienteRegistrado) {
//           if (usuarioEntrante.activo) {
//             if (usuarioEntrante.aprobado) {
//               const { dataSupa, errorSupa } = await this.authService.comenzarLogueoYPushToken(usuarioEntrante, "google", accessToken.result.idToken);
//               this.supUser = dataSupa!.user;
//               this.supSession = dataSupa!.session;
//               this.supResponse = JSON.stringify(dataSupa, null, 2);
//               console.log('SIGN google: accessToken.result.idToken: ', accessToken.result.idToken);
//               if (errorSupa) throw errorSupa;
//               return dataSupa;

//             } else {
//               throw new Error("El usuario se encuentra rechazado.");
//             }
//           } else {
//             throw new Error("El usuario esta en estado pendiente de aprobacion.");
//           }
//         } else { //si no es usuario registrado
//           const { dataSupa, errorSupa } = await this.authService.comenzarLogueoYPushToken(usuarioEntrante, "google", accessToken.result.idToken);
//           this.supUser = dataSupa!.user;
//           this.supSession = dataSupa!.session;
//           this.supResponse = JSON.stringify(dataSupa, null, 2);
//           console.log('SIGN google: accessToken.result.idToken: ', accessToken.result.idToken);
//           if (errorSupa) throw errorSupa;
//           return dataSupa;
//         }
//       } else {
//         console.warn('[DEBUG] No se encontró el usuario');
//         throw new Error("El usuario no se encuestra registrado.");
//       }

//       // // 🔹 Iniciar sesión en Supabase con el token (crea la cuenta en supabase con el mail)
//       // const { data, error } = await this.supabaseService.supabase.auth.signInWithIdToken({
//       //   provider: 'google',
//       //   token: accessToken.result.idToken,
//       //   // nonce: undefined, // 👈 evita conflicto de nonces
//       // });

//     } catch (error) {
//       console.error('Google sign-in error:', error);
//       throw error;
//     }
//   }


//   /** 🔹 CERRAR SESIÓN SOCIAL*/
//   async signOut() {
//     this.refresh_Access_token = undefined;
//     this.loginResponse = undefined;
//     this.supUser = undefined;
//     this.supSession = undefined;
//     this.supResponse = undefined;
//     await SocialLogin.logout({ provider: 'google' }).
//       then(() => console.log('Signed Out')).
//       catch((e: any) => { console.log('Signed Out'); });
//   }

//   /** 🔹 OBTENER USUARIO ACTUAL */
//   getCurrentUser() {
//     return this.supabaseService.supabase.auth.getUser();
//   }

  /** 🔹 ESCUCHAR CAMBIOS DE SESIÓN */
  // onAuthStateChange(callback: (event: string, session: any) => void) {
  //   return this.supabaseService.supabase.auth.onAuthStateChange(callback);
  // }
}

