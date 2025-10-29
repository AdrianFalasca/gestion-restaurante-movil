import { inject, Injectable } from '@angular/core';
import { SocialLogin } from '@capgo/capacitor-social-login';
import { SupabaseService } from './supabase-service';
import { environment } from 'src/environments/environment';

@Injectable({
  providedIn: 'root'
})
export class SocialLoginService {
  supabaseService = inject(SupabaseService);
  accessToken: any = "";

    async initializeSocialLogin() {
    await SocialLogin.initialize({
      google: {
        webClientId: environment.googleWebClientId,
      },
      facebook: {
        appId: 'TU_FACEBOOK_APP_ID',
        clientToken: 'TU_FACEBOOK_CLIENT_TOKEN',
      },
      apple: {},
    });
  }

  /** 🔹 GOOGLE */
  async signInWithGoogle() {
    try {
      const result = await SocialLogin.login({
        provider: 'google',
        options: { scopes: ['email', 'profile'] },
      });

      console.log('Google login result:', result);

      // 🔹 Adaptación: el token puede estar en distintos lugares según la versión
      const accessToken =
        (result as any)?.response?.accessToken ||
        (result as any)?.result?.accessToken ||
        (result as any)?.accessToken;

      if (!accessToken) {
        throw new Error('No se pudo obtener el accessToken de Google');
      }

      // 🔹 Iniciar sesión en Supabase con el token
      const { data, error } = await this.supabaseService.supabase.auth.signInWithIdToken({
        provider: 'google',
        token: accessToken,
      });

      if (error) throw error;
      return data;
    } catch (error) {
      console.error('Google sign-in error:', error);
      throw error;
    }
  }

  /** 🔹 APPLE */
  async signInWithApple() {
    try {
      const result = await SocialLogin.login({
        provider: 'apple',
        options: { scopes: ['email', 'name'] },
      });

      console.log('Apple login result:', result);

      const idToken =
        (result as any)?.response?.identityToken ||
        (result as any)?.result?.identityToken ||
        (result as any)?.identityToken;

      if (!idToken) throw new Error('No se pudo obtener el identityToken de Apple');

      const { data, error } = await this.supabaseService.supabase.auth.signInWithIdToken({
        provider: 'apple',
        token: idToken,
      });

      if (error) throw error;
      return data;
    } catch (error) {
      console.error('Apple sign-in error:', error);
      throw error;
    }
  }

  /** 🔹 FACEBOOK */
  async signInWithFacebook() {
    try {
      const result = await SocialLogin.login({
        provider: 'facebook',
        options: { permissions: ['email', 'public_profile'] },
      });

      console.log('Facebook login result:', result);

      const accessToken =
        (result as any)?.response?.accessToken ||
        (result as any)?.result?.accessToken ||
        (result as any)?.accessToken;

      if (!accessToken) {
        throw new Error('No se pudo obtener el accessToken de Facebook');
      }

      const { data, error } = await this.supabaseService.supabase.auth.signInWithIdToken({
        provider: 'facebook',
        token: accessToken,
      });

      if (error) throw error;
      return data;
    } catch (error) {
      console.error('Facebook sign-in error:', error);
      throw error;
    }
  }

  /** 🔹 CERRAR SESIÓN */
  async signOut() {
    await this.supabaseService.supabase.auth.signOut();
    await SocialLogin.logout({ provider: 'google' }); // o 'apple', 'facebook'
  }

  /** 🔹 OBTENER USUARIO ACTUAL */
  getCurrentUser() {
    return this.supabaseService.supabase.auth.getUser();
  }

  /** 🔹 ESCUCHAR CAMBIOS DE SESIÓN */
  onAuthStateChange(callback: (event: string, session: any) => void) {
    return this.supabaseService.supabase.auth.onAuthStateChange(callback);
  }
}

