// src/app/servicios/mesas-service.ts
import { Injectable, inject } from '@angular/core';
import { AuthService } from './auth-service';

export type TipoMesa = 'vip' | 'standard' | 'mov_reducida';
export type EstadoMesa = 'disponible' | 'ocupada' | 'reservada' | 'fuera_servicio';

export interface MesaInsert {
  numero_de_mesa: number;
  capacidad: number;
  tipo: TipoMesa;
  foto_url: string;
  estado?: EstadoMesa; // default en DB: 'disponible'
}

export interface MesaRow {
  id: number;
  numero_de_mesa: number;
  capacidad: number;
  tipo: TipoMesa;
  estado: EstadoMesa;
  foto_url: string;
  creado_en: string; // ISO string
}

@Injectable({ providedIn: 'root' })
export class MesasService {
  private auth = inject(AuthService);
  private db = this.auth.supabaseService.supabase;

  /** ¿Existe ya una mesa con ese número? */
  async existeNumero(numeroDeMesa: number): Promise<boolean> {
    const { count, error } = await this.db
      .from('mesas')
      .select('id', { head: true, count: 'exact' })
      .eq('numero_de_mesa', numeroDeMesa);

    if (error) throw error;
    return (count ?? 0) > 0;
  }

  /** Sube la foto al bucket `mesas_fotos` y devuelve una URL pública (o firmada si el bucket es privado) */
  async subirFoto(archivo: File, numeroDeMesa: number): Promise<string> {
    const ext = (archivo.name.split('.').pop() || 'jpg').toLowerCase();
    const path = `mesa_${numeroDeMesa}_${Date.now()}.${ext}`;

    const { error: upErr } = await this.db
      .storage
      .from('mesas_fotos') // 🔔 asegurate de crear este bucket
      .upload(path, archivo, {
        contentType: archivo.type || 'image/jpeg',
        upsert: false,
        cacheControl: '3600',
      });

    if (upErr) throw upErr;

    // Bucket público:
    const { data } = this.db.storage.from('mesas_fotos').getPublicUrl(path);
    return data.publicUrl;

    // Si lo hicieras PRIVADO, usarías:
    // const { data: signed, error: signErr } = await this.db.storage.from('mesas_fotos').createSignedUrl(path, 60 * 60);
    // if (signErr) throw signErr;
    // return signed.signedUrl;
  }

  /** Inserta una mesa (requiere foto_url ya obtenida) y retorna el id */
  async crearMesa(input: MesaInsert): Promise<number> {
    const payload = {
      numero_de_mesa: input.numero_de_mesa,
      capacidad: input.capacidad,
      tipo: input.tipo,
      foto_url: input.foto_url,
      estado: input.estado ?? 'disponible',
    };

    const { data, error } = await this.db
      .from('mesas')
      .insert(payload)
      .select('id')
      .single();

    if (error) throw error;
    return data!.id as number;
  }

  /** Flujo completo: valida unicidad, sube foto y crea la mesa */
  async crearMesaConFoto(args: {
    numero_de_mesa: number;
    capacidad: number;
    tipo: TipoMesa;
    estado?: EstadoMesa;
    foto: File;
  }): Promise<number> {
    // 1) Unicidad de numero_de_mesa
    if (await this.existeNumero(args.numero_de_mesa)) {
      throw new Error('Ya existe una mesa con ese número.');
    }

    // 2) Subir foto
    const foto_url = await this.subirFoto(args.foto, args.numero_de_mesa);

    // 3) Insert en DB
    return this.crearMesa({
      numero_de_mesa: args.numero_de_mesa,
      capacidad: args.capacidad,
      tipo: args.tipo,
      estado: args.estado,
      foto_url,
    });
  }

  /** Listar mesas (ordenadas por número) */
  async listarMesas(): Promise<MesaRow[]> {
    const { data, error } = await this.db
      .from('mesas')
      .select('id, numero_de_mesa, capacidad, tipo, estado, foto_url, creado_en')
      .order('numero_de_mesa', { ascending: true });

    if (error) throw error;
    return (data ?? []) as MesaRow[];
  }

  /** (Opcional) Listado paginado */
  // async listarMesasPaginado(page = 1, pageSize = 20): Promise<MesaRow[]> {
  //   const from = (page - 1) * pageSize;
  //   const to = from + pageSize - 1;
  //   const { data, error } = await this.db
  //     .from('mesas')
  //     .select('id, numero_de_mesa, capacidad, tipo, estado, foto_url, creado_en')
  //     .order('numero_de_mesa', { ascending: true })
  //     .range(from, to);
  //   if (error) throw error;
  //   return (data ?? []) as MesaRow[];
  // }
}
