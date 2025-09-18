import { Component, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormBuilder, Validators, ReactiveFormsModule, AbstractControl, AsyncValidatorFn } from '@angular/forms';
import {
  IonContent, IonItem, IonLabel, IonInput,
  IonSelect, IonSelectOption, IonButton, IonImg, IonNote, IonList, IonSpinner
} from '@ionic/angular/standalone';
import Swal from 'sweetalert2';

import { MesasService, TipoMesa, MesaRow } from 'src/app/servicios/mesas-service';
import { NavbarComponent } from '../navbar/navbar.component';
import { SaosaSpinnerComponent } from '../saosa-spinner/saosa-spinner.component';

@Component({
  selector: 'app-mesas',
  standalone: true,
  imports: [
    CommonModule, ReactiveFormsModule,
    IonContent, IonItem, IonLabel, IonInput, IonSelect, IonSelectOption,
    IonButton, IonImg, IonNote, IonList, IonSpinner,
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

  // estado de carga de imágenes
  imgLoading = signal<Record<number, boolean>>({});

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
      this.swalError('La foto debe ser JPG/PNG/WEBP y pesar hasta 2MB.');
      input.value = '';
      return;
    }

    this.fotoFile = file;
    const reader = new FileReader();
    reader.onload = () => (this.fotoPreview = reader.result as string);
    reader.readAsDataURL(file);
  }

  // ===== Modal OK estilo navbar =====
  abrirOk(msg: string) { this.okMsg.set(msg); this.mostrarOk.set(true); }
  cerrarOk() { this.mostrarOk.set(false); }

  // ========= SUBMIT =========
  async enviar() {
    if (this.form.pending) return;
    if (this.form.invalid || !this.fotoFile) {
      this.form.markAllAsTouched();
      if (!this.fotoFile) this.swalWarn('Falta cargar la foto de la mesa.');
      return;
    }

    this.isEnviando.set(true);
    try {
      const { numero_de_mesa, capacidad, tipo } = this.form.value;
      await this.mesasSvc.crearMesaConFoto({
        numero_de_mesa: Number(numero_de_mesa),
        capacidad: Number(capacidad),
        tipo: tipo as TipoMesa,
        foto: this.fotoFile!,
      });

      this.form.reset({ tipo: 'standard' });
      this.fotoFile = undefined;
      this.fotoPreview = undefined;

      this.abrirOk('Mesa creada correctamente.');
      if (this.mostrandoLista()) await this.refrescarLista();
    } catch (e: any) {
      console.error(e);
      this.swalError(e?.message || 'No se pudo crear la mesa.');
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

  onImgWillLoad(n: number) {
    this.setImgLoading(n, true);
  }

  onImgDidLoad(n: number) {
    this.setImgLoading(n, false);
  }

  onImgError(m: MesaRow) {
    this.setImgLoading(m.numero_de_mesa, false);
    (m as any).foto_url = 'assets/imgs/mesa_placeholder.png';
  }

  private setImgLoading(n: number, v: boolean) {
    const curr = { ...this.imgLoading() };
    curr[n] = v;
    this.imgLoading.set(curr);
  }

  // ========= SWEETALERT (solo warn/error) =========
  private swalWarn(msg: string) {
    return Swal.fire({ icon: 'warning', title: 'Atención', text: msg, position: 'center', heightAuto: false, backdrop: true });
  }
  private swalError(msg: string) {
    return Swal.fire({ icon: 'error', title: 'Ups', text: msg, position: 'center', heightAuto: false, backdrop: true });
  }

  get f() { return this.form.controls; }
}
