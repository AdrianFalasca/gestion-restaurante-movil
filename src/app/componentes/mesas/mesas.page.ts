// src/app/componentes/mesas/mesas.page.ts
import { Component, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormBuilder, Validators, ReactiveFormsModule, AbstractControl, AsyncValidatorFn } from '@angular/forms';
import {
  IonContent, IonItem, IonLabel, IonInput, IonSelect, IonSelectOption, IonButton, IonNote, IonList
} from '@ionic/angular/standalone';
import Swal from 'sweetalert2';

import { MesasService, TipoMesa, MesaRow } from 'src/app/servicios/mesas-service';
import { NavbarComponent } from '../../comp-reutilizables/navbar/navbar.component';
import { SaosaSpinnerComponent } from '../saosa-spinner/saosa-spinner.component';

import { Capacitor } from '@capacitor/core';
import { Share } from '@capacitor/share';
import { Filesystem, Directory } from '@capacitor/filesystem';
import { Router } from '@angular/router';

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
  private router = inject(Router);

  // estado del form
  isEnviando = signal(false);
  fotoFile?: File;
  fotoPreview?: string;
  sinFoto = "assets/imgs/sin_imagen.jpg";

  // modal OK + QR (para cuando creás la mesa y generás el QR al final)
  mostrarOk = signal(false);
  okMsg = signal<string>('');
  qrCargando = signal(false);
  qrPreviewUrl = signal<string | null>(null);
  selectedMesa = signal<MesaRow | null>(null);

  // helper
  textoQr = '';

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

  // Modal OK
  abrirOk(msg: string) { this.okMsg.set(msg); this.mostrarOk.set(true); }
  cerrarOk() {
    this.mostrarOk.set(false);
    this.qrPreviewUrl.set(null);
    this.qrCargando.set(false);
    this.selectedMesa.set(null);
  }

  // SUBMIT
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

      // 1) Crear mesa
      mesaIdCreada = await this.mesasSvc.crearMesaConFoto({
        numero_de_mesa: Number(numero_de_mesa),
        capacidad: Number(capacidad),
        tipo: tipo as TipoMesa,
        foto: this.fotoFile!,
      });

      // 2) Buscar la mesa recién creada
      const creada = await this.mesasSvc.getMesaById(mesaIdCreada);
      if (!creada) throw new Error('No se pudo recuperar la mesa recién creada.');

      // 3) Generar QR inmediatamente
      const qrUrl = await this.mesasSvc.generarQrParaMesa(creada);

      // 4) Reset UI
      this.form.reset({ tipo: 'standard' });
      this.fotoFile = undefined;
      this.fotoPreview = undefined;

      // 5) Mostrar modal con QR
      this.okMsg.set(`Mesa ${creada.numero_de_mesa} creada y QR generado.`);
      this.selectedMesa.set({ ...creada, qr_mesa: qrUrl });
      this.qrPreviewUrl.set(qrUrl);
      this.mostrarOk.set(true);
    } catch (e: any) {
      if (mesaIdCreada) { try { await this.mesasSvc.eliminarMesa(mesaIdCreada); } catch {} }
      console.error(e);
      this.swalError(e?.message || 'No se pudo crear la mesa con su QR.');
    } finally {
      this.isEnviando.set(false);
    }
  }

  // QR (solo para modal post-alta)
  onQrImgLoaded() { this.qrCargando.set(false); }
  onQrImgError()  { this.qrCargando.set(false); this.swalError('No se pudo cargar la imagen del QR.'); }

  // Navegar al nuevo listado
  irAMesasCargadas() {
    this.router.navigateByUrl('/mesas-cargadas');
  }

  // SWEETALERT
  private swalWarn(msg: string) {
    return Swal.fire({ icon: 'warning', title: 'Atención', text: msg, position: 'center', heightAuto: false, backdrop: true });
  }
  private swalError(msg: string) {
    return Swal.fire({ icon: 'error', title: 'Ups', text: msg, position: 'center', heightAuto: false, backdrop: true });
  }

  get f() { return this.form.controls; }
}
