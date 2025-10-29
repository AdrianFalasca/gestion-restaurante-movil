import { Injectable, inject } from '@angular/core';
import { jsPDF } from 'jspdf';
import { SupabaseService } from './supabase-service';
import { PedidosService } from './pedidos.service';
import { UsuarioService } from './usuario-service';

// Si querés guardar un registro, podés luego crear una tabla "facturas" y hacer insert.
// Por ahora devolvemos { numero, url, path }.

@Injectable({ providedIn: 'root' })
export class FacturasService {
  private sb = inject(SupabaseService);
  private pedidos = inject(PedidosService);
  private usuarioService = inject(UsuarioService);

  // === 1) Reservar número via RPC ===
  private async reservarNumero(): Promise<number> {
    const { data, error } = await this.sb.supabase.rpc('reservar_numero_factura');
    if (error) throw error;
    const nro = Number(data);
    if (!Number.isFinite(nro)) throw new Error('No se pudo reservar el número de factura.');
    return nro;
  }

  private async generarPdfBlob(params: {
    numero: number;
    pedidoId: number;
    restaurante: { nombre: string; direccion?: string; cuit?: string; condicionIva?: string };
  }): Promise<Blob> {
    const { numero, pedidoId, restaurante } = params;

    // ===== Cuenta (detalle, totales, mesa, % desc, propina)
    const cuenta = await this.pedidos.obtenerCuenta(pedidoId);

    // ===== Cliente (leer usuario_id y buscar en usuarios)
    let clienteNombre = 'Cliente anónimo';
    try {
      const { data: ped, error: e1 } = await this.sb.supabase
        .from('pedidos')
        .select('usuario_id')
        .eq('id', pedidoId)
        .maybeSingle();

      if (!e1 && ped?.usuario_id) {
        const usuario = await this.usuarioService.obtenerUsuarioPorId(ped.usuario_id);
        if (usuario) {
          clienteNombre = [usuario.nombre, usuario.apellido].filter(Boolean).join(' ').trim() || 'Cliente anónimo';
        }
      }
    } catch (err) {
      console.error('[Factura] Error al obtener cliente:', err);
    }

    // ===== Fechas/Número
    const fecha = new Date();
    const fechaStr = fecha.toLocaleString('es-AR', { dateStyle: 'short', timeStyle: 'short' });
    const nroStr = String(numero).padStart(8, '0');

    // ===== PDF
    const doc = new jsPDF();

    // ===== Logo (izquierda)
    const logoPath = 'assets/imgs/logo_negro.png';
    const marginL = 14;
    const marginR = 196;
    let leftX = marginL;
    const topY = 10;

    try {
      const resp = await fetch(logoPath);
      if (resp.ok) {
        const blob = await resp.blob();
        const dataUrl = await new Promise<string>((res) => {
          const fr = new FileReader();
          fr.onload = () => res(fr.result as string);
          fr.readAsDataURL(blob);
        });
        doc.addImage(dataUrl, 'PNG', marginL, topY, 20, 20);
        leftX = marginL + 24;
      }
    } catch {
      /* sin logo, seguimos */
    }

    // ===== Encabezado izquierdo: Restaurante
    const baseY = 16;
    doc.setTextColor(0, 0, 0);
    doc.setFontSize(16);
    doc.text((restaurante.nombre ?? 'Restaurante').trim(), leftX, baseY);

    doc.setFontSize(10);
    let yLeft = baseY + 6;

    if (restaurante.direccion) {
      const dirLines = doc.splitTextToSize((restaurante.direccion ?? '').trim(), 100);
      dirLines.forEach((line: string) => { doc.text(line, leftX, yLeft); yLeft += 5; });
    }

    if (restaurante.cuit) {
      doc.text(`CUIT: ${(restaurante.cuit ?? '').trim()}`, leftX, yLeft);
      yLeft += 5;
    }

    if (restaurante.condicionIva) {
      doc.text(`Condición IVA: ${restaurante.condicionIva}`, leftX, yLeft);
      yLeft += 5;
    }

    // ===== Encabezado derecho: Factura/Pedido/Mesa (alineado a margen derecho)
    doc.setFontSize(14);
    doc.text(`FACTURA C N° ${nroStr}`, marginR, baseY, { align: 'right' });

    doc.setFontSize(10);
    let yRight = baseY + 6;
    doc.text(`Fecha: ${fechaStr}`, marginR, yRight, { align: 'right' });
    yRight += 5;
    doc.text(`Pedido: #${pedidoId}`, marginR, yRight, { align: 'right' });
    yRight += 5;
    if (cuenta.mesa_numero != null) {
      doc.text(`Mesa: ${cuenta.mesa_numero}`, marginR, yRight, { align: 'right' });
    }

    // ===== Datos del cliente
    const afterHeaderY = Math.max(yLeft, yRight + 2, 34);
    doc.setFontSize(10);
    doc.text(`Cliente: ${clienteNombre}`, marginL, afterHeaderY);
    doc.text(`Condición IVA: Consumidor Final`, marginL, afterHeaderY + 5);

    // ===== Detalle
    let y = afterHeaderY + 14;
    doc.setFontSize(11);
    doc.text('Detalle', marginL, y);
    y += 6;

    doc.setFontSize(10);
    // cabecera de columnas (ajustadas a la derecha)
    doc.text('Producto', marginL, y);
    doc.text('Cant.', 120, y);
    doc.text('Unit.', 145, y);
    doc.text('Importe', 190, y, { align: 'right' });
    y += 4;
    doc.line(marginL, y, 196, y);
    y += 6;

    // filas del detalle (ajustadas a la nueva alineación)
    (cuenta.items ?? []).forEach((it: any) => {
      const nombre = (it.producto ?? '').slice(0, 48);
      doc.text(nombre, marginL, y);
      doc.text(String(it.cantidad ?? 0), 120, y);
      doc.text(this.mon(it.unitario ?? 0), 145, y);
      doc.text(this.mon(it.importe ?? 0), 190, y, { align: 'right' });
      y += 6;
      if (y > 260) { doc.addPage(); y = 20; }
    });

    y += 2; 
    doc.line(marginL, y, 196, y); 
    y += 8;

    // === NORMALIZAR Y CALCULAR (NUEVO) ===
    const subtotal     = Number(cuenta?.total_sin_descuento ?? 0);
    const descuentoPct = Number(cuenta?.descuento_pct ?? 0);
    const propinaMonto = Number(cuenta?.propina ?? 0);
    // si luego incorporás descuento_monto en la cuenta, podés priorizarlo aquí:
    const descuentoMonto = Math.round(subtotal * (descuentoPct / 100) * 100) / 100;
    const totalCalc = Math.max(0, subtotal - descuentoMonto + propinaMonto);

    // ===== Totales (SIEMPRE mostrar líneas de Descuento y Propina)
    doc.text(`Subtotal: ${this.mon(subtotal)}`, 196, y, { align: 'right' }); 
    y += 6;

    doc.text(`Descuento (${descuentoPct}%): -${this.mon(descuentoMonto)}`, 196, y, { align: 'right' });
    y += 6;

    doc.text(`Propina: ${this.mon(propinaMonto)}`, 196, y, { align: 'right' });
    y += 6;

    doc.setFontSize(12);
    doc.text(`TOTAL: ${this.mon(totalCalc)}`, 196, y, { align: 'right' });

    y += 6;
    doc.setFontSize(9);
    doc.text('IVA incluido', 196, y, { align: 'right' });

    // ===== Pie
    y += 12;
    doc.setFontSize(9);
    doc.text('', marginL, y);

    return doc.output('blob');
  }

  private mon(n: number) {
    return new Intl.NumberFormat('es-AR', { style: 'currency', currency: 'ARS', maximumFractionDigits: 2 }).format(n ?? 0);
  }

  // === 3) Subir a Storage y devolver URL de DESCARGA directa ===
  private async subirPdfAStorage(
    blob: Blob,
    numero: number,
    pedidoId: number
  ): Promise<{ path: string; url: string }> {
    const nroStr = String(numero).padStart(8, '0');

    // Podés meter carpetas si querés, p.ej. `2025/10/...`
    const fileName = `factura-${nroStr}-pedido-${pedidoId}.pdf`;
    const path = fileName; // si querés carpetas: `facturas/${fileName}`

    const { error } = await this.sb.supabase
      .storage
      .from('facturas_pdfs')
      .upload(path, blob, {
        contentType: 'application/pdf',
        upsert: false,
      });

    if (error) throw error;

    // URL pública de vista
    const { data: pub } = this.sb.supabase
      .storage
      .from('facturas_pdfs')
      .getPublicUrl(path);

    const viewUrl = pub.publicUrl;

    // ✅ URL de descarga directa (cumple “Tocá para descargar ahora”)
    const downloadUrl = `${viewUrl}?download=${encodeURIComponent(fileName)}`;

    return { path, url: downloadUrl };
  }

  /**
   * API principal: genera y sube el PDF. Devuelve {numero, url, path}.
   * - numera con RPC
   * - arma PDF con datos reales del pedido
   * - sube a "facturas_pdfs"
   */
  async generarFactura(pedidoId: number): Promise<{ numero: number; url: string; path: string }> {
    const numero = await this.reservarNumero();
    const blob = await this.generarPdfBlob({
      numero,
      pedidoId,
      restaurante: {
        nombre: 'SAOSA Restaurante',
        direccion: 'Av. Bartolomé Mitre 750, Avellaneda, Buenos Aires',
        cuit: '20-12345678-9',
      },
    });
    const { path, url } = await this.subirPdfAStorage(blob, numero, pedidoId);
    return { numero, url, path };
  }
}
