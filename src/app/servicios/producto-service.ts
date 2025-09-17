import { inject, Injectable } from '@angular/core';
import { SupabaseService } from './supabase-service';
import { environment } from 'src/environments/environment';
import { Producto, ProductoFoto } from '../interfaces/interfaces';

@Injectable({ providedIn: 'root' })
export class ProductoService {
  private sb = inject(SupabaseService);

  async getTipoProductoId(nombre: 'plato'|'bebida') {
    const { data, error } = await this.sb.supabase
      .from('tipo_producto')
      .select('id')
      .eq('nombre', nombre)
      .maybeSingle();

    if (error) throw error;
    if (!data?.id) throw new Error(`No existe tipo_producto '${nombre}'`);
    return data.id as number;
  }

  async existeEnCarta(id_tipo_producto: number, nombre: string): Promise<boolean> {
    const { data, error } = await this.sb.supabase
      .from('producto')
      .select('id')
      .eq('id_tipo_producto', id_tipo_producto)
      .eq('nombre', nombre)
      .maybeSingle();

    if (error && (error as any).code !== 'PGRST116') throw error;
    return !!data;
  }

  async crearProducto(p: Producto): Promise<number> {
    const { data, error } = await this.sb.supabase
      .from('producto')
      .insert(p)
      .select('id')
      .single();

    if (error) throw error;
    return data!.id as number;
  }

  async subirFoto(file: File, ruta: string): Promise<string> {
    // Bucket definido en environment (crealo en Supabase Storage)
    const bucket = environment.supabaseStorageBucketProductos || 'productos';

    const { data, error } = await this.sb.supabase.storage
      .from(bucket)
      .upload(ruta, file, { upsert: true });

    if (error) throw error;

    const { data: pub } = this.sb.supabase.storage.from(bucket).getPublicUrl(ruta);
    return pub.publicUrl;
  }

  async guardarFotoBD(f: Omit<ProductoFoto, 'id'>): Promise<number> {
    const { data, error } = await this.sb.supabase
      .from('producto_foto')
      .insert(f)
      .select('id')
      .single();

    if (error) throw error;
    return data!.id as number;
  }
}
