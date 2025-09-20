import { Component, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormBuilder, Validators, ReactiveFormsModule, AbstractControl, AsyncValidatorFn } from '@angular/forms';
import {
  IonContent, IonItem, IonLabel, IonInput,
  IonSelect, IonSelectOption, IonButton, IonNote, IonList
} from '@ionic/angular/standalone';
import Swal from 'sweetalert2';

import { MesasService, TipoMesa, MesaRow } from 'src/app/servicios/mesas-service';
import { NavbarComponent } from '../navbar/navbar.component';
import { SaosaSpinnerComponent } from '../saosa-spinner/saosa-spinner.component';

import { Capacitor } from '@capacitor/core';
import { Share } from '@capacitor/share';
import { Filesystem, Directory } from '@capacitor/filesystem';

@Component({
  selector: 'app-mesas',
  standalone: true,
  imports: [
    CommonModule, ReactiveFormsModule,
    IonContent, IonItem, IonLabel, IonInput, IonSelect, IonSelectOption,
    IonButton, IonNote, IonList,
    NavbarComponent, SaosaSpinnerComponent
  ],
  templateUrl: './mesas.page.html',
  styleUrls: ['./mesas.page.scss'],
})
export class MesasPage {
  private fb = inject(FormBuilder);
  private mesasSvc = inject(MesasService);

  // estado del form
  isEnviando = signal(false);
  fotoFile?: File;
  fotoPreview?: string;

  // estado del listado
  mostrandoLista = signal(false);
  cargandoLista = signal(false);
  mesas = signal<MesaRow[]>([]);

  // modal “OK” estilo navbar
  mostrarOk = signal(false);
  okMsg = signal<string>('');
  // Para ver QR en el modal
  qrPreviewUrl = signal<string | null>(null);
  // Mesa actualmente seleccionada para el modal de QR
  selectedMesa = signal<MesaRow | null>(null);

  // estado de carga de imágenes (thumbs)
  imgLoading = signal<Record<number, boolean>>({});

  // estado por mesa mientras se genera/regenera QR
  generandoQr = signal<Record<number, boolean>>({});

  form = this.fb.group({
    numero_de_mesa: [
      null,
      [Validators.required, Validators.min(1), Validators.pattern(/^[1-9]\d*$/)],
      [this.unicoNumero()]
    ],
    capacidad: [
      null,
      [Validators.required, Validators.min(1), Validators.pattern(/^[1-9]\d*$/)]
    ],
    tipo: ['standard' as TipoMesa, [Validators.required, this.tipoValido()]],
  });

  private tipoValido() {
    const allowed: TipoMesa[] = ['vip', 'standard', 'mov_reducida'];
    return (control: AbstractControl) =>
      allowed.includes(control.value) ? null : { tipoInvalido: true };
  }

  private unicoNumero(): AsyncValidatorFn {
    return async (control: AbstractControl) => {
      const v = Number(control.value);
      if (!v || v < 1) return null;
      try {
        const existe = await this.mesasSvc.existeNumero(v);
        return existe ? { numeroRepetido: true } : null;
      } catch {
        return null;
      }
    };
  }

  onFileChange(ev: Event) {
    const input = ev.target as HTMLInputElement;
    const file = input.files?.[0];
    if (!file) return;

    const okMime = /^image\/(jpeg|png|webp|heic|jpg)$/i.test(file.type || '');
    const okSize = file.size <= 5 * 1024 * 1024;
    if (!okMime || !okSize) {
      this.fotoFile = undefined;
      this.fotoPreview = undefined;
      this.swalError('La foto debe ser JPG/PNG/WEBP y pesar hasta 5MB.');
      input.value = '';
      return;
    }

    this.fotoFile = file;
    const reader = new FileReader();
    reader.onload = () => (this.fotoPreview = reader.result as string);
    reader.readAsDataURL(file);
  }

  // ===== Modal OK estilo navbar =====
  abrirOk(msg: string) {
    this.okMsg.set(msg);
    this.qrPreviewUrl.set(null); // por si vengo de ver un QR
    this.selectedMesa.set(null);
    this.mostrarOk.set(true);
  }
  cerrarOk() {
    this.mostrarOk.set(false);
    this.qrPreviewUrl.set(null);
    this.selectedMesa.set(null);
  }

  // ========= SUBMIT =========
  async enviar() {
    if (this.form.pending) return;
    if (this.form.invalid || !this.fotoFile) {
      this.form.markAllAsTouched();
      if (!this.fotoFile) this.swalWarn('Falta cargar la foto de la mesa.');
      return;
    }

    this.isEnviando.set(true);
    let mesaIdCreada: number | null = null;

    try {
      const { numero_de_mesa, capacidad, tipo } = this.form.value;

      // 1) Crear mesa (devuelve id)
      mesaIdCreada = await this.mesasSvc.crearMesaConFoto({
        numero_de_mesa: Number(numero_de_mesa),
        capacidad: Number(capacidad),
        tipo: tipo as TipoMesa,
        foto: this.fotoFile!,
      });

      // 2) Buscar la mesa recién creada
      const creada = await this.mesasSvc.getMesaById(mesaIdCreada);
      if (!creada) throw new Error('No se pudo recuperar la mesa recién creada.');

      // 3) Generar QR inmediatamente (si falla, vamos al catch y hacemos rollback)
      const qrUrl = await this.mesasSvc.generarQrParaMesa(creada);

      // 4) Reset de UI
      this.form.reset({ tipo: 'standard' });
      this.fotoFile = undefined;
      this.fotoPreview = undefined;

      // 5) OK con preview del QR
      this.okMsg.set(`Mesa ${creada.numero_de_mesa} creada y QR generado.`);
      this.selectedMesa.set({ ...creada, qr_mesa: qrUrl });
      this.qrPreviewUrl.set(qrUrl);
      this.mostrarOk.set(true);

      // 6) Refrescar listado si está visible
      if (this.mostrandoLista()) await this.refrescarLista();
    } catch (e: any) {
      // ROLLBACK si ya existe la mesa pero falló algo (típicamente el QR)
      if (mesaIdCreada) {
        try { await this.mesasSvc.eliminarMesa(mesaIdCreada); } catch {}
      }
      console.error(e);
      this.swalError(e?.message || 'No se pudo crear la mesa con su QR.');
    } finally {
      this.isEnviando.set(false);
    }
  }


  // ========= LISTADO =========
  async toggleLista() {
    const show = !this.mostrandoLista();
    this.mostrandoLista.set(show);
    if (show) await this.refrescarLista();
  }

  async refrescarLista() {
    this.cargandoLista.set(true);
    try {
      const data = await this.mesasSvc.listarMesas();
      this.mesas.set(data);

      // inicializo spinners de cada imagen
      const map: Record<number, boolean> = {};
      for (const m of data) map[m.numero_de_mesa] = true;
      this.imgLoading.set(map);
    } catch (e: any) {
      this.swalError(e?.message || 'No se pudo cargar el listado.');
    } finally {
      this.cargandoLista.set(false);
    }
  }

  onImgWillLoad(n: number) { this.setImgLoading(n, true); }
  onImgDidLoad(n: number) { this.setImgLoading(n, false); }
  onImgError(m: MesaRow) {
    this.setImgLoading(m.numero_de_mesa, false);
    (m as any).foto_url = 'assets/imgs/mesa_placeholder.png';
  }
  private setImgLoading(n: number, v: boolean) {
    const curr = { ...this.imgLoading() };
    curr[n] = v;
    this.imgLoading.set(curr);
  }

  // ========= QR: generar / ver =========
  private setGenerandoQr(id: number, v: boolean) {
    this.generandoQr.set({ ...this.generandoQr(), [id]: v });
  }

  async generarQr(m: MesaRow) {
    this.setGenerandoQr(m.id, true);
    this.isEnviando.set(true); // usa tu spinner overlay general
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

  verQr(m: MesaRow) {
    if (!m.qr_mesa) {
      this.swalWarn('Esta mesa todavía no tiene QR generado.');
      return;
    }
    this.selectedMesa.set(m);
    this.okMsg.set(`QR de la mesa ${m.numero_de_mesa}`);
    this.qrPreviewUrl.set(m.qr_mesa);
    this.mostrarOk.set(true);
  }

  // ========= Descargar / Compartir QR =========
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
    const len = bytes.byteLength;
    for (let i = 0; i < len; i++) binary += String.fromCharCode(bytes[i]);
    return btoa(binary);
  }

  private isShareCancel(err: any): boolean {
    const name = (err?.name || '').toLowerCase();
    const msg  = (err?.message || '').toLowerCase();
    return name === 'aborterror' || msg.includes('abort') || msg.includes('cancel');
  }

  private fileNameForCurrentQr(): string {
    const n = this.selectedMesa()?.numero_de_mesa;
    return `qr_mesa_${n ?? 'saosa'}.png`;
  }

  // async descargarQr() {
  //   try {
  //     const blob = await this.getQrBlob();
  //     const nombre = this.fileNameForCurrentQr();

  //     if (!Capacitor.isNativePlatform()) {
  //       // WEB/PWA: descarga directa
  //       const a = document.createElement('a');
  //       const url = URL.createObjectURL(blob);
  //       a.href = url;
  //       a.download = nombre;
  //       document.body.appendChild(a);
  //       a.click();
  //       a.remove();
  //       URL.revokeObjectURL(url);
  //       return;
  //     }

  //     // NATIVO: guardar archivo en Documentos
  //     const base64 = await this.blobToBase64(blob);
  //     await Filesystem.writeFile({
  //       path: nombre,
  //       data: base64,
  //       directory: Directory.Documents,
  //       recursive: true,
  //     });

  //     this.abrirOk('QR guardado en Documentos.');
  //   } catch (e: any) {
  //     console.error(e);
  //     this.swalError(e?.message || 'No se pudo descargar el QR.');
  //   }
  // }

  async compartirQr() {
    try {
      const blob = await this.getQrBlob();
      const nombre = this.fileNameForCurrentQr();

      if (!Capacitor.isNativePlatform()) {
        // WEB/PWA: usa Web Share API si está disponible
        const file = new File([blob], nombre, { type: 'image/png' });
        const navAny = navigator as any;

        if (navAny?.share && navAny?.canShare?.({ files: [file] })) {
          await navAny.share({
            title: 'QR de mesa SAOSA',
            text: `QR mesa ${this.selectedMesa()?.numero_de_mesa ?? ''}`,
            files: [file],
          });
        } else {
          // Fallback: descarga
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

      // NATIVO: escribe en caché y comparte
      const base64 = await this.blobToBase64(blob);
      await Filesystem.writeFile({
        path: nombre,
        data: base64,
        directory: Directory.Cache,
      });

      const { uri } = await Filesystem.getUri({
        path: nombre,
        directory: Directory.Cache,
      });

      await Share.share({
        title: 'QR de mesa SAOSA',
        text: `QR mesa ${this.selectedMesa()?.numero_de_mesa ?? ''}`,
        url: uri,
        dialogTitle: 'Compartir QR',
      });
    } catch (e: any) {
      console.warn('Share aborted or failed:', e);
      if (this.isShareCancel(e)) {
        // Cancelación del usuario: aviso suave (sin error)
        this.swalWarn('No se compartió.');
        return;
      }
      this.swalError(e?.message || 'No se pudo compartir el QR.');
    }
  }

  // ========= SWEETALERT =========
  private swalWarn(msg: string) {
    return Swal.fire({ icon: 'warning', title: 'Atención', text: msg, position: 'center', heightAuto: false, backdrop: true });
  }
  private swalError(msg: string) {
    return Swal.fire({ icon: 'error', title: 'Ups', text: msg, position: 'center', heightAuto: false, backdrop: true });
  }

  get f() { return this.form.controls; }
}
