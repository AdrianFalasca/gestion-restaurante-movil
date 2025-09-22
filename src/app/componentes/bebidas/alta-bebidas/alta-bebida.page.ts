import { Component, OnInit, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormBuilder, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import {IonGrid, IonRow, IonCol, IonIcon, IonContent, IonItem, IonInput, IonTextarea, IonButton, IonImg, IonTitle, IonToolbar, IonToast
} from '@ionic/angular/standalone';
import { Haptics, ImpactStyle } from '@capacitor/haptics';

import { SaosaSpinnerComponent } from 'src/app/componentes/saosa-spinner/saosa-spinner.component';
import { ProductoService } from 'src/app/servicios/producto-service';
import { FotoService } from 'src/app/servicios/foto-service';
import { FotoGaleriaService } from 'src/app/servicios/foto-galeria.service';
import { NavbarComponent } from '../../navbar/navbar.component';

type FormBebida = {
  nombre: string;
  descripcion: string;
  tiempo_prep_min: number;
  precio: number;
};

@Component({
  selector: 'app-alta-bebida',
  standalone: true,
  templateUrl: './alta-bebida.page.html',
  styleUrls: ['./alta-bebida.page.scss'],
  imports: [
    IonTitle, CommonModule, ReactiveFormsModule, NavbarComponent,
    IonContent, IonItem, IonInput, IonTextarea,  IonButton, IonImg,
    IonToolbar, SaosaSpinnerComponent, IonGrid, IonRow, IonCol, IonIcon, IonToast
  ],
})
export class AltaBebidaPage implements OnInit {

  private fb = inject(FormBuilder);
  private productoSrv = inject(ProductoService);
  private fotoSrv = inject(FotoService);
  private galeriaSrv = inject(FotoGaleriaService);

  miFormulario!: FormGroup;

  error = signal<string>('');
  isProcesando = signal(false);
  submitted = false;
  spinnerText = signal<string | null>(null);

  
  toastOpen = signal(false);
  toastMsg = signal('');
  toastColor = signal<'danger' | 'success' | 'warning' | 'medium'>('danger');
  toastIcon = signal('alert-circle-outline');

  
  fotos: File[] = [];
  previews: string[] = [];

  ngOnInit(): void {
    this.miFormulario = this.fb.group({
      nombre: ['', [Validators.required, Validators.minLength(3), Validators.maxLength(60)]],
      descripcion: ['', [Validators.required, Validators.minLength(10), Validators.maxLength(500)]],
      tiempo_prep_min: [5, [Validators.required, Validators.min(5), Validators.max(150)]],
      precio: [300, [Validators.required, Validators.min(300)]],
    });
  }

  
  isInvalid(ctrl: keyof FormBebida) {
    const c = this.miFormulario.get(ctrl as string);
    return !!c && c.invalid && (c.dirty || c.touched || this.submitted);
  }
  errorOf(ctrl: keyof FormBebida) {
    return this.miFormulario.get(ctrl as string)?.errors || {};
  }

  private async showToast(
    msg: string,
    color: 'danger' | 'success' | 'warning' | 'medium' = 'danger',
    icon: string = 'alert-circle-outline'
  ) {
    this.toastMsg.set(msg);
    this.toastColor.set(color);
    this.toastIcon.set(icon);
    this.toastOpen.set(true);
    try { await Haptics.impact({ style: ImpactStyle.Medium }); } catch {}
  }
  private showError(msg: string) { this.showToast(msg, 'danger', 'alert-circle-outline'); }
  private showOk(msg: string) { this.showToast(msg, 'success', 'checkmark-circle-outline'); }

  

  async guardar() {
    this.submitted = true;
    this.error.set('');
    try { await Haptics.impact({ style: ImpactStyle.Medium }); } catch {}


    this.spinnerText.set('Guardando bebida…');
    this.isProcesando.set(true);

    try {
      const { nombre, descripcion, tiempo_prep_min, precio } = this.miFormulario.value as FormBebida;
      const nombreTrim = nombre.trim();

      
      // === Pre-chequeo de duplicado ===
    const existe = await this.productoSrv.existeProducto(nombreTrim, 'bebida');
    if (existe) {
      this.showError('¡Ya existe esta bebida!');
      return;
    }


      const payload = {
        nombre: nombreTrim,
        descripcion: descripcion.trim(),
        tiempo_prep_min: +tiempo_prep_min,
        precio: +precio,
        tipo: 'bebida' as const
      };

      const idProd = await this.productoSrv.guardarProducto(payload);

      // Subir fotos
      for (let i = 0; i < this.fotos.length; i++) {
        this.spinnerText.set(`Subiendo foto ${i + 1}/${this.fotos.length}…`);
        const archivo = this.fotos[i];
        const mime = (archivo.type || 'image/jpeg').toLowerCase();
        const ext = mime.includes('png') ? 'png' : 'jpg';
        const ruta = `bebida_${idProd}_${Date.now()}_${i + 1}.${ext}`;

        const url = await this.productoSrv.subirFotoAStorage(archivo, ruta);
        await this.productoSrv.guardarFotoBD({ id_producto: idProd, url, orden: i + 1 });
      }

      this.spinnerText.set('Finalizando…');
      this.resetear();
      this.showOk('Bebida creada correctamente.');
    } catch (e: any) {
      const msg = (e?.message || '').toLowerCase();
      const status = e?.status ?? e?.code ?? e?.statusCode;
      if (status === 409 || msg.includes('duplicate') || msg.includes('unique')) {
        this.showError('¡Ya existe esta bebida!');
      } else {
        this.showError('Error inesperado guardando la bebida.');
      }
    } finally {
      this.isProcesando.set(false);
      this.spinnerText.set(null);
    }
  }

  
  async tomarFotoCamara() {
    if (this.fotos.length >= 3) { this.showToast('Solo se permiten 3 fotos', 'warning'); return; }
    this.spinnerText.set('Abriendo cámara…');
    this.isProcesando.set(true);
    try {
      const f = await this.fotoSrv.tomarFoto();
      if (!f) { this.showError('No se pudo tomar la foto'); return; }
      this.pushFoto(f);
    } catch {
      this.showError('Error accediendo a la cámara');
    } finally {
      this.isProcesando.set(false);
      this.spinnerText.set(null);
    }
  }

  async tomarFotoGaleria() {
    if (this.fotos.length >= 3) { this.showToast('Solo se permiten 3 fotos', 'warning'); return; }
    this.spinnerText.set('Seleccionando imagen…');
    this.isProcesando.set(true);
    try {
      const f = await this.galeriaSrv.tomarDeGaleria();
      if (!f) { this.showError('No se pudo seleccionar la imagen'); return; }
      this.pushFoto(f);
    } catch {
      this.showError('Error abriendo la galería');
    } finally {
      this.isProcesando.set(false);
      this.spinnerText.set(null);
    }
  }

  quitarFoto(i: number) {
    try { URL.revokeObjectURL(this.previews[i]); } catch {}
    this.previews.splice(i, 1);
    this.fotos.splice(i, 1);
  }

  private pushFoto(file: File) {
    const allowed = ['image/jpeg','image/png'];
    if (!allowed.includes((file.type || '').toLowerCase())) {
      this.showError('Formato no soportado (solo JPG/PNG).');
      return;
    }
    this.fotos.push(file);
    this.previews.push(URL.createObjectURL(file));
  }

  private resetear() {
    this.miFormulario.reset({
      nombre: '',
      descripcion: '',
      tiempo_prep_min: 5,
      precio: 300
    });
    this.submitted = false;
    this.fotos = [];
    for (const u of this.previews) { try { URL.revokeObjectURL(u); } catch {} }
    this.previews = [];
  }

  ngOnDestroy() {
    for (const u of this.previews) { try { URL.revokeObjectURL(u); } catch {} }
    this.previews = [];
  }
}
