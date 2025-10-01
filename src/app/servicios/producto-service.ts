import { inject, Injectable } from '@angular/core';
import { SupabaseService } from './supabase-service';
import { environment } from 'src/environments/environment';
import { Producto, ProductoFoto } from '../interfaces/interfaces';

@Injectable({ providedIn: 'root' })
export class ProductoService {
  private sb = inject(SupabaseService);

  // ================== ALTAS ==================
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

  // ================== EXISTENCIAS / BÚSQUEDA ==================
  async existeProducto(nombre: string, tipo: string): Promise<boolean> {
    const { count, error } = await this.sb.supabase
      .from('productos')
      .select('id', { count: 'exact', head: true })
      .eq('tipo', tipo.trim().toLowerCase())
      .ilike('nombre', nombre.trim());

    if (error) throw error;
    return (count ?? 0) > 0;
  }

  /** Búsqueda libre por nombre (ilike) */
  async buscarPorNombreIlike(texto: string) {
    const { data, error } = await this.sb.supabase
      .from('productos')
      .select('id, nombre, descripcion, precio, tipo, tiempo_prep_min')
      .ilike('nombre', `%${texto}%`)
      .order('nombre', { ascending: true });

    if (error) throw error;
    return data ?? [];
  }

  // ================== LISTADOS ==================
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

  /** Un producto con sus fotos (para detalle/previa) */
  async obtenerProductoConFotos(productoId: number) {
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
      .eq('id', productoId)
      .single();

    if (error) throw error;

    return {
      id: data.id,
      nombre: data.nombre,
      descripcion: data.descripcion,
      precio: data.precio,
      tipo: data.tipo,
      tiempo_prep_min: data.tiempo_prep_min,
      fotos: (data as any).fotos?.map((x: any) => x.url) ?? [],
    };
  }

  // ================== HELPERS CLAVE PARA PEDIDOS ==================
  /** Precio actual desde DB (NO confiar en el mostrado en cliente) */
  async obtenerPrecioActual(productoId: number): Promise<number> {
    const { data, error } = await this.sb.supabase
      .from('productos')
      .select('precio')
      .eq('id', productoId)
      .single();

    if (error) throw error;

    const precio = Number(data?.precio ?? 0);
    if (!Number.isFinite(precio) || precio <= 0) {
      throw new Error('Precio inválido del producto');
    }
    return precio;
  }

  /** Para toasts/confirmaciones: nombre + precio actual */
  async obtenerProductoBasico(productoId: number): Promise<{ id: number; nombre: string; precio: number; tipo: string }> {
    const { data, error } = await this.sb.supabase
      .from('productos')
      .select('id, nombre, precio, tipo')
      .eq('id', productoId)
      .single();

    if (error) throw error;

    return {
      id: data.id,
      nombre: data.nombre,
      precio: Number(data.precio),
      tipo: data.tipo,
    };
  }

  /**
   * Trae todos los productos de la BBDD
   * @returns any[]
   */
  async traerProductos(){
    const { data, error } = await this.sb.supabase
    .from('productos')
    .select('*')

    if (error) throw error;
    return (data);
  }
}
