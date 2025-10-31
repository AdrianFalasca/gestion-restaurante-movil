import { Injectable } from '@angular/core';
import { createClient, SupabaseClient } from "@supabase/supabase-js";
import { AuthFlowType } from '@supabase/supabase-js'; // 👈 IMPORTANTE
import { environment } from 'src/environments/environment';

@Injectable({
  providedIn: 'root'
})
export class SupabaseService {
  from(arg0: string) {
    throw new Error('Method not implemented.');
  }
  supabase: SupabaseClient;

  bucketPerfil = "foto_perfil";
  mbMax = 5;
  tamañoMaximoFoto = this.mbMax * 1024 * 1024;


  constructor() {

    // this.supabase = createClient(
    //   environment.supabaseUrl,
    //   environment.supabaseKey
    // );

    this.supabase = createClient(environment.supabaseUrl, environment.supabaseSecretRoleKey, {
      auth: {
        autoRefreshToken: true,
        persistSession: true,
        detectSessionInUrl: false,
        // flowType: 'pkce', // 👈 string literal, no enum
      },
    });

    // console.log('Métodos de auth:', Object.keys(this.supabase.auth)); // debug
  }

  async crearBucket() {
    const { data, error } = await this.supabase.storage.createBucket(this.bucketPerfil, {
      public: true,
      fileSizeLimit: "5MB",
      allowedMimeTypes: ["image/jpg", "image/png", "image/gif", 'image/webp']
    });
    console.log(data, error);
    return { data, error };
  }

  async subirFotoPerfil(archivo: File, nombreFoto: string) {
    if (!archivo || archivo.size > this.tamañoMaximoFoto) {
      let error = new Error(`El archivo es muy grande. Máximo ${this.mbMax} MB. El archivo (${archivo == null}) tiene ${archivo!.size} mb.`);
      return error;
    } else {
      const nombreArchivo = `${nombreFoto}_${Date.now()}_${archivo.name}`;
      const { data, error, linkPublico } = await this.supabase.storage.from(this.bucketPerfil).upload(nombreArchivo, archivo).
        then(({ data, error }) => {
          console.log("data: ", data, " --error: ", error);
          console.log("path: ", data!.path);
          let linkPublico;
          linkPublico = this.supabase
            .storage
            .from(this.bucketPerfil)
            .getPublicUrl(data!.path); // ruta = nombreArchivo
          return { data, error, linkPublico }
        });
      console.log(data, error, linkPublico);
      return { data, error, linkPublico };
    }
  }

  descargarImagen() {

  }

  async getUserProfile() {
    const { data: user } = await this.supabase.auth.getUser();

    if (user) {
      const { data, error } = await this.supabase
        .from('profiles')
        .select('*')
        .eq('id', user.user!.id)
        .single();

      return data;
    }
  }

    // Example: Update user profile
  async updateUserProfile(updates: any) {
    let retorno = null;
    const { data: user } = await this.supabase.auth.getUser();

    if (user) {
      const { data, error } = await this.supabase
        .from('profiles')
        .update(updates)
        .eq('id', user.user!.id);

        retorno = data;
      }
      return retorno;
  }

}
