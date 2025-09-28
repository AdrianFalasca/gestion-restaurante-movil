import { inject, Injectable } from '@angular/core';
import { SupabaseService } from './supabase-service';
import { environment } from 'src/environments/environment';
import { Producto, ProductoFoto } from '../interfaces/interfaces';

@Injectable({ providedIn: 'root' })
export class ProductoService {
  private sb = inject(SupabaseService);



  async guardarProducto(p: Omit<Producto, 'id'>): Promise<number> {
    const { data, error } = await this.sb.supabase
      .from('productos')
      .insert(p)
      .select('id')
      .single();

    if (error) throw error;
    return data!.id as number;
  }

  
  async subirFotoAStorage(file: File, ruta: string): Promise<string> {
    const bucket = environment.supabaseStorageBucketProductos || 'productos';
    const { error } = await this.sb.supabase.storage.from(bucket).upload(ruta, file, { upsert: true });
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

  async existeProducto(nombre: string, tipo: string): Promise<boolean> {
  const { count, error } = await this.sb.supabase
    .from('productos')
    .select('id', { count: 'exact', head: true })
    .eq('tipo', tipo.trim().toLowerCase())
    .ilike('nombre', nombre.trim()); 

  if (error) throw error;
  return (count ?? 0) > 0;
}


async listarTodosConFotos() {
  
  const { data, error } = await this.sb.supabase
    .from('productos')
    .select(`
      id,
      nombre,
      descripcion,
      precio,
      tipo,
      tiempo_prep_min,
      fotos:producto_foto ( url )
    `)
    .order('nombre');

  if (error) throw error;

  return (data ?? []).map(p => ({
    id: p.id,
    nombre: p.nombre,
    descripcion: p.descripcion,
    precio: p.precio,
    tipo: p.tipo,
    tiempo_prep_min: p.tiempo_prep_min,
    fotos: (p as any).fotos?.map((x: any) => x.url) ?? [],
  }));
}



}
