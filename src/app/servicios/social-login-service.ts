import { inject, Injectable } from '@angular/core';
import { SocialLogin } from '@capgo/capacitor-social-login';
import { environment } from 'src/environments/environment';
import { AuthService } from './auth-service';

@Injectable({
  providedIn: 'root'
})
export class SocialLoginService {
  authService = inject(AuthService);
  supabaseService = this.authService.supabaseService;

  accessToken: any = null;
  refresh_Access_token: any = null;
  loginResponse: any = null;
  supUser: any = null;
  supSession: any = null;
  supResponse: any = null;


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

      const accessToken = (respuesta as any);
      this.loginResponse = JSON.stringify(accessToken.result, null, 2);
      this.refresh_Access_token = accessToken.result.idToken;

      if (!accessToken) {
        throw new Error('No se pudo obtener el accessToken de Google');
      }

      // 🔹 Iniciar sesión en Supabase con el token
      const { data, error } = await this.supabaseService.supabase.auth.signInWithIdToken({
        provider: 'google',
        token: accessToken.result.idToken,
        // nonce: undefined, // 👈 evita conflicto de nonces
      });

      this.supUser = data.user;
      this.supSession = data.session;
      this.supResponse = JSON.stringify(data, null, 2);

      console.log('SIGN google: accessToken.result.idToken: ', accessToken.result.idToken);

      if (error) throw error;
      return data;
    } catch (error) {
      console.error('Google sign-in error:', error);
      throw error;
    }
  }


  /** 🔹 CERRAR SESIÓN */
  async signOut() {
    await this.supabaseService.supabase.auth.signOut();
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

