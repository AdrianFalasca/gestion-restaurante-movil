import { Injectable, inject } from '@angular/core';
import { AuthService } from './auth-service';
import QRCode from 'qrcode';
import { SupabaseService } from './supabase-service';

export type TipoMesa = 'vip' | 'standard' | 'mov_reducida';
export type EstadoMesa = 'disponible' | 'ocupada' | 'reservada' | 'fuera_servicio';

export interface MesaInsert {
  numero_de_mesa: number;
  capacidad: number;
  tipo: TipoMesa;
  foto_url: string;
  estado?: EstadoMesa; // default en DB: 'disponible'
  // qr_mesa NO se envía al crear: se genera luego => queda NULL
}

export interface MesaRow {
  id: number;
  numero_de_mesa: number;
  capacidad: number;
  tipo: TipoMesa;
  estado: EstadoMesa;
  foto_url: string;
  creado_en: string; // ISO string
  qr_mesa: string | null; // URL del QR (o null si no generado)
  usuario_asignado_id: number | null; // 👈 agregado

}

@Injectable({ providedIn: 'root' })
export class MesasService {
  private auth = inject(AuthService);
  private db = this.auth.supabaseService.supabase;
  private sb = inject(SupabaseService);

  /** ===== Helpers de ruta/nombre para Storage ===== */
  private qrFilePath(numMesa: number) {
    // Ruta determinista para permitir "Regenerar" (sobrescribir)
    return `mesa-${numMesa}.png`;
  }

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

    const { error: upErr } = await this.db.storage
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

    // Si el bucket fuera PRIVADO, usarías createSignedUrl(...)
  }

  /** Inserta una mesa (requiere foto_url ya obtenida) y retorna el id */
  async crearMesa(input: MesaInsert): Promise<number> {
    const payload = {
      numero_de_mesa: input.numero_de_mesa,
      capacidad: input.capacidad,
      tipo: input.tipo,
      foto_url: input.foto_url,
      estado: input.estado ?? 'disponible',
      // qr_mesa queda NULL por defecto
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

  /** Genera el QR "saosa:mesa:<numero>" y guarda la URL en qr_mesa */
async generarQrParaMesa(m: MesaRow): Promise<string> {
  if (!m?.id || !m?.numero_de_mesa) throw new Error('Faltan datos de la mesa.');

  // 0) Diagnóstico de sesión
  const { data: sessData, error: sessErr } = await this.auth.supabaseService.supabase.auth.getSession();
  console.log('session?', sessData?.session, sessErr);
  if (!sessData?.session) {
    throw new Error('STORAGE: no hay sesión (usuario anon). Iniciá sesión o abre la policy a anon.');
  }

  // 1) Generar QR (DataURL)
  const contenido = `saosa:mesa:${m.numero_de_mesa}`;
  const dataUrl = await QRCode.toDataURL(contenido, {
    errorCorrectionLevel: 'M',
    width: 1024,
    margin: 4,
    type: 'image/png',
    color: { dark: '#000000', light: '#ffffff' },
  });

  // 2) DataURL -> Blob
  const blob = await (await fetch(dataUrl)).blob();

  // 3) Subir al bucket `qrs` con NOMBRE ÚNICO para forzar INSERT y evitar owner-mismatch
  const filePath = `mesa-${m.numero_de_mesa}-${Date.now()}.png`;

  const { error: upErr } = await this.db.storage
    .from('qrs')
    .upload(filePath, blob, {
      contentType: 'image/png',
      cacheControl: '3600',
      upsert: false, // <--- IMPORTANTE: sólo INSERT
    });

  if (upErr) throw new Error('STORAGE: ' + upErr.message);

  // 4) URL pública (si el bucket es público)
  const { data: pub } = this.db.storage.from('qrs').getPublicUrl(filePath);
  const finalUrl = pub.publicUrl;

  // 5) Guardar en tabla
  const { error: updErr } = await this.db
    .from('mesas')
    .update({ qr_mesa: finalUrl })
    .eq('id', m.id);

  if (updErr) throw new Error('TABLE: ' + updErr.message);

  return finalUrl;
}


  /** Listar mesas (ordenadas por número) */
  async listarMesas(): Promise<MesaRow[]> {
    const { data, error } = await this.db
      .from('mesas')
      .select('id, numero_de_mesa, capacidad, tipo, estado, foto_url, creado_en, qr_mesa')
      .order('numero_de_mesa', { ascending: true });

    if (error) throw error;
    return (data ?? []) as MesaRow[];
  }

  /** Actualizar sólo la URL del QR (por si lo necesitás suelto) */
  async updateQrMesa(mesaId: number, qrUrl: string | null): Promise<void> {
    const { error } = await this.db
      .from('mesas')
      .update({ qr_mesa: qrUrl })
      .eq('id', mesaId);

    if (error) throw error;
  }

  /** (Opcional) Borrar archivo QR del Storage (si cambiás número o eliminás mesa) */
  async borrarQrArchivo(numeroDeMesa: number): Promise<void> {
    const filePath = this.qrFilePath(numeroDeMesa);
    const { error } = await this.db.storage.from('qrs').remove([filePath]);
    if (error) throw error;
  }

  /** (Opcional) Listado paginado */
  // async listarMesasPaginado(page = 1, pageSize = 20): Promise<MesaRow[]> {
  //   const from = (page - 1) * pageSize;
  //   const to = from + pageSize - 1;
  //   const { data, error } = await this.db
  //     .from('mesas')
  //     .select('id, numero_de_mesa, capacidad, tipo, estado, foto_url, creado_en, qr_mesa')
  //     .order('numero_de_mesa', { ascending: true })
  //     .range(from, to);
  //   if (error) throw error;
  //   return (data ?? []) as MesaRow[];
  // }

  async getMesaById(id: number): Promise<MesaRow | null> {
    const { data, error } = await this.db
      .from('mesas')
      .select('id, numero_de_mesa, capacidad, tipo, estado, foto_url, creado_en, qr_mesa')
      .eq('id', id)
      .maybeSingle();

    if (error) throw error;
    return (data as MesaRow) ?? null;
  }

  async eliminarMesa(id: number): Promise<void> {
    const { error } = await this.db.from('mesas').delete().eq('id', id);
    if (error) throw error;
  }

  async asignarMesa(mesaId: number, usuarioId: number): Promise<void> {
    const { error } = await this.db
      .from('mesas')
      .update({ estado: 'ocupada', usuario_asignado_id: usuarioId })
      .eq('id', mesaId);
    if (error) throw error;
  }

  async liberarMesa(mesaId: number): Promise<void> {
    const { error } = await this.db
      .from('mesas')
      .update({ estado: 'disponible', usuario_asignado_id: null })
      .eq('id', mesaId);
    if (error) throw error;
  }



  /////////////////////Punto 11 /////////
  
   
  parseMesaIdFromQr(texto: string): number | null {
    const s = String(texto).trim();
    const m =
      s.match(/saosa:mesa:(\d+)/i) ||        // ← contenido que genera tu QR
      s.match(/mesa-(\d+)-\d+\.png$/i) ||    // ← nombre de archivo en el bucket
      s.match(/\/mesa\/(\d+)(?:\D|$)/i);     // ← por si usás deep-link /mesa/1
    return m ? Number(m[1]) : null;
  }

  /** Devuelve la mesa asignada al usuario (o null si no tiene) */
  async getMesaAsignadaDeUsuario(usuarioId: number): Promise<MesaRow | null> {
    const { data, error } = await this.db
      .from('mesas')
      .select('id, numero_de_mesa, capacidad, tipo, estado, foto_url, creado_en, qr_mesa, usuario_asignado_id')
      
      .eq('usuario_asignado_id', usuarioId)
      .order('id', { ascending: false })
      .limit(1)
      .maybeSingle();
    
    if (error) throw error;
    return (data as MesaRow) ?? null;
  }

  /** Devuelve el usuario_asignado_id de una mesa dado su NÚMERO (o null si no hay). */
async getUsuarioAsignadoIdPorNumero(numeroDeMesa: number): Promise<number | null> {
  const { data, error } = await this.db
    .from('mesas')
    .select('usuario_asignado_id')
    .eq('numero_de_mesa', numeroDeMesa)
    .maybeSingle();

  if (error) throw error;
  return (data?.usuario_asignado_id ?? null) as number | null;
}

  


//////////////////////////////////////
}


  
  
  



