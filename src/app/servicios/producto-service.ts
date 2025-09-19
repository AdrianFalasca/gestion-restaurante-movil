import { inject, Injectable } from '@angular/core';
import { SupabaseService } from './supabase-service';
import { environment } from 'src/environments/environment';
import { Producto, ProductoFoto } from '../interfaces/interfaces';

@Injectable({ providedIn: 'root' })
export class ProductoService {
  private sb = inject(SupabaseService);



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

  async existeProducto(nombre: string, tipo: string): Promise<boolean> {
    const { data, error } = await this.sb.supabase
      .from('producto')
      .select('id', { count: 'exact', head: true })
      .eq('tipo', tipo)
      .ilike('nombre', nombre.trim()); // o .eq('nombre', nombre.trim())

    if (error) throw error;
    return (data?.length ?? 0) > 0;
  }

  // NUEVO: guarda un producto con 'tipo' string
  async guardarProducto(p: Omit<Producto, 'id'>): Promise<number> {
    const { data, error } = await this.sb.supabase
      .from('producto')
      .insert(p)
      .select('id')
      .single();

    if (error) throw error;
    return data!.id as number;
  }

  // SIN CAMBIOS: subida a storage
  async subirFotoAStorage(file: File, ruta: string): Promise<string> {
    const bucket = environment.supabaseStorageBucketProductos || 'productos';
    const { error } = await this.sb.supabase.storage.from(bucket).upload(ruta, file, { upsert: true });
    if (error) throw error;
    const { data: pub } = this.sb.supabase.storage.from(bucket).getPublicUrl(ruta);
    return pub.publicUrl;
  }

  // SIN CAMBIOS: guardar registro en producto_foto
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
