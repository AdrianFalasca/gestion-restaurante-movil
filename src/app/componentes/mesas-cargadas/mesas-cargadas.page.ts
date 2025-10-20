import { Component, OnInit, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import {
  IonContent, IonButton, IonNote,
  IonCard, IonCardHeader, IonCardTitle, IonCardSubtitle, IonCardContent
} from '@ionic/angular/standalone';
import Swal from 'sweetalert2';

import { MesasService, MesaRow } from 'src/app/servicios/mesas-service';
import { NavbarComponent } from 'src/app/comp-reutilizables/navbar/navbar.component';
import { SaosaSpinnerComponent } from 'src/app/componentes/saosa-spinner/saosa-spinner.component';

import { Capacitor } from '@capacitor/core';
import { Share } from '@capacitor/share';
import { Filesystem, Directory } from '@capacitor/filesystem';
import { Router } from '@angular/router';

@Component({
  selector: 'app-mesas-cargadas',
  standalone: true,
  imports: [
    CommonModule,
    IonContent, IonButton, IonNote,
    IonCard, IonCardHeader, IonCardTitle, IonCardSubtitle, IonCardContent,
    NavbarComponent, SaosaSpinnerComponent
  ],
  templateUrl: './mesas-cargadas.page.html',
  styleUrls: ['./mesas-cargadas.page.scss'],
})
export class MesasCargadasPage implements OnInit {
  private mesasSvc = inject(MesasService);
  private router = inject(Router);

  // estado general
  isEnviando = signal(false);
  cargandoLista = signal(false);
  mesas = signal<MesaRow[]>([]);
  imgLoading = signal<Record<number, boolean>>({});
  generandoQr = signal<Record<number, boolean>>({});

  // modal QR
  mostrarOk = signal(false);
  okMsg = signal<string>('');
  qrCargando = signal(false);
  qrPreviewUrl = signal<string | null>(null);
  selectedMesa = signal<MesaRow | null>(null);

  ngOnInit(): void {
    void this.refrescarLista();
  }

  // Abre modal simple “OK”
  abrirOk(msg: string): void {
    this.okMsg.set(msg);
    this.mostrarOk.set(true);
  }

  async refrescarLista(): Promise<void> {
    this.cargandoLista.set(true);
    try {
      const data = await this.mesasSvc.listarMesas();
      this.mesas.set(data);

      const map: Record<number, boolean> = {};
      for (const m of data) map[m.numero_de_mesa] = true;
      this.imgLoading.set(map);
    } catch (e: any) {
      this.swalError(e?.message || 'No se pudo cargar el listado.');
    } finally {
      this.cargandoLista.set(false);
    }
  }

  // imagen thumb
  onImgDidLoad(n: number): void {
    this.setImgLoading(n, false);
  }
  onImgError(m: MesaRow): void {
    this.setImgLoading(m.numero_de_mesa, false);
    (m as any).foto_url = 'assets/imgs/mesa_placeholder.png';
  }
  private setImgLoading(n: number, v: boolean): void {
    const curr = { ...this.imgLoading() };
    curr[n] = v;
    this.imgLoading.set(curr);
  }

  // QR
  private setGenerandoQr(id: number, v: boolean): void {
    this.generandoQr.set({ ...this.generandoQr(), [id]: v });
  }

  async generarQr(m: MesaRow): Promise<void> {
    this.setGenerandoQr(m.id, true);
    this.isEnviando.set(true);
    try {
      await this.mesasSvc.generarQrParaMesa(m);
      this.abrirOk(`QR generado para la mesa ${m.numero_de_mesa}.`);
      await this.refrescarLista();
    } catch (e: any) {
      console.error(e);
      this.swalError(e?.message || 'No se pudo generar el QR.');
    } finally {
      this.setGenerandoQr(m.id, false);
      this.isEnviando.set(false);
    }
  }

  verQr(m: MesaRow): void {
    if (!m.qr_mesa) { this.swalWarn('Esta mesa todavía no tiene QR generado.'); return; }
    this.selectedMesa.set(m);
    this.okMsg.set(`QR de la mesa ${m.numero_de_mesa}`);
    this.qrCargando.set(true);
    this.qrPreviewUrl.set(m.qr_mesa);
    this.mostrarOk.set(true);
  }

  onQrImgLoaded(): void { this.qrCargando.set(false); }
  onQrImgError(): void  { this.qrCargando.set(false); this.swalError('No se pudo cargar la imagen del QR.'); }

  // compartir QR
  private async getQrBlob(): Promise<Blob> {
    const url = this.qrPreviewUrl();
    if (!url) throw new Error('No hay QR para descargar/compartir.');
    const res = await fetch(url);
    if (!res.ok) throw new Error('No se pudo obtener la imagen del QR.');
    return await res.blob();
  }
  private async blobToBase64(blob: Blob): Promise<string> {
    const buf = await blob.arrayBuffer();
    let binary = '';
    const bytes = new Uint8Array(buf);
    for (let i = 0; i < bytes.byteLength; i++) binary += String.fromCharCode(bytes[i]);
    return btoa(binary);
  }
  private fileNameForCurrentQr(): string {
    const n = this.selectedMesa()?.numero_de_mesa;
    return `qr_mesa_${n ?? 'saosa'}.png`;
  }
  private isShareCancel(err: any): boolean {
    const name = (err?.name || '').toLowerCase();
    const msg  = (err?.message || '').toLowerCase();
    return name === 'aborterror' || msg.includes('abort') || msg.includes('cancel');
  }

  async compartirQr(): Promise<void> {
    try {
      const blob = await this.getQrBlob();
      const nombre = this.fileNameForCurrentQr();

      if (!Capacitor.isNativePlatform()) {
        const file = new File([blob], nombre, { type: 'image/png' });
        const navAny = navigator as any;

        if (navAny?.share && navAny?.canShare?.({ files: [file] })) {
          await navAny.share({
            title: 'QR de mesa SAOSA',
            text: `QR mesa ${this.selectedMesa()?.numero_de_mesa ?? ''}`,
            files: [file],
          });
        } else {
          const a = document.createElement('a');
          const url = URL.createObjectURL(blob);
          a.href = url;
          a.download = nombre;
          document.body.appendChild(a);
          a.click();
          a.remove();
          URL.revokeObjectURL(url);
        }
        return;
      }

      const base64 = await this.blobToBase64(blob);
      await Filesystem.writeFile({ path: nombre, data: base64, directory: Directory.Cache });
      const { uri } = await Filesystem.getUri({ path: nombre, directory: Directory.Cache });

      await Share.share({
        title: 'QR de mesa SAOSA',
        text: `QR mesa ${this.selectedMesa()?.numero_de_mesa ?? ''}`,
        url: uri,
        dialogTitle: 'Compartir QR',
      });
    } catch (e: any) {
      console.warn('Share aborted or failed:', e);
      if (this.isShareCancel(e)) { this.swalWarn('No se compartió.'); return; }
      this.swalError(e?.message || 'No se pudo compartir el QR.');
    }
  }

  cerrarOk(): void {
    this.mostrarOk.set(false);
    this.qrPreviewUrl.set(null);
    this.qrCargando.set(false);
    this.selectedMesa.set(null);
  }

  volver(): void {
    this.router.navigateByUrl('/home');
  }

  // SweetAlert helpers
  private swalWarn(msg: string) {
    return Swal.fire({ icon: 'warning', title: 'Atención', text: msg, position: 'center', heightAuto: false, backdrop: true });
  }
  private swalError(msg: string) {
    return Swal.fire({ icon: 'error', title: 'Ups', text: msg, position: 'center', heightAuto: false, backdrop: true });
  }
}
