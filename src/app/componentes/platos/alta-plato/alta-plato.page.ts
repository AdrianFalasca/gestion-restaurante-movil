import { Component, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import {
  ReactiveFormsModule, FormBuilder, Validators,
  FormGroup, FormControl
} from '@angular/forms';
import { Haptics, ImpactStyle } from '@capacitor/haptics';
import {
  IonContent, IonItem, IonInput, IonTextarea, IonButton, IonNote, IonLabel
} from '@ionic/angular/standalone';
import { ToastController } from '@ionic/angular';

import { ProductoService } from 'src/app/servicios/producto-service';
import { FotoService } from 'src/app/servicios/foto-service';
import { FotoGaleriaService } from 'src/app/servicios/foto-galeria.service';
import { NavbarComponent } from '../../navbar/navbar.component';

type FormProducto = FormGroup<{
  nombre: FormControl<string>;
  descripcion: FormControl<string>;
  tiempo_prep_min: FormControl<number>;
  precio: FormControl<number>;
}>;

// ===== FLAGS DE PRUEBA =====
const MODO_OFFLINE_TEST = false;  // <- poné false para usar Supabase real
const TIMEOUT_OP = 9000;         // ms para cada op (insert/foto/bd)

// Utils
function withTimeout<T>(p: Promise<T>, ms: number, label = 'op'): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const id = setTimeout(() => reject(new Error(`${label} timeout (${ms}ms)`)), ms);
    p.then(v => { clearTimeout(id); resolve(v); }, e => { clearTimeout(id); reject(e); });
  });
}
const sleep = (ms: number) => new Promise(r => setTimeout(r, ms));

@Component({
  selector: 'app-alta-plato',
  standalone: true,
  templateUrl: './alta-plato.page.html',
  styleUrls: ['./alta-plato.page.scss'],
  imports: [
    IonLabel, CommonModule, ReactiveFormsModule,
    IonNote, IonContent, IonItem, IonInput, IonTextarea, IonButton,
    NavbarComponent,
  ],
})
export class AltaPlatoPage {
  private fb = inject(FormBuilder);
  private productoSrv = inject(ProductoService);
  private fotosSrv = inject(FotoService);
  private galeriaSrv = inject(FotoGaleriaService);
  private toast = inject(ToastController);

  fotos: File[] = [];
  previews: string[] = [];
  procesando = false;

  form: FormProducto = this.fb.nonNullable.group({
    nombre: ['', [Validators.required, Validators.minLength(3), Validators.maxLength(60)]],
    descripcion: ['', [Validators.required, Validators.minLength(10), Validators.maxLength(500)]],
    tiempo_prep_min: [15, { nonNullable: true, validators: [Validators.required, Validators.min(1), Validators.max(150)] }],
    precio: [0,      { nonNullable: true, validators: [Validators.required, Validators.min(300)] }],
  });

  get f() { return this.form.controls; }

  async tomarFotoCamara() {
    if (this.fotos.length >= 3) return this.msg('Solo se permiten 3 fotos');
    const file = await this.fotosSrv.tomarFoto();
    this.fotos.push(file);
    this.previews.push(URL.createObjectURL(file));
  }

  async tomarFotoGaleria() {
    if (this.fotos.length >= 3) return this.msg('Solo se permiten 3 fotos');
    const file = await this.galeriaSrv.tomarDeGaleria();
    this.fotos.push(file);
    this.previews.push(URL.createObjectURL(file));
  }

  quitarFoto(i: number) {
    try { URL.revokeObjectURL(this.previews[i]); } catch {}
    this.previews.splice(i, 1);
    this.fotos.splice(i, 1);
  }

  async guardar() {
    await Haptics.impact({ style: ImpactStyle.Medium });
    this.msg('Paso 0: submit OK');

    if (this.form.invalid) { this.msg('Formulario inválido'); return; }
    if (this.fotos.length !== 3) { this.msg('Cargá exactamente 3 fotos'); return; }
    if (this.procesando) return;

    this.procesando = true;
    // Watchdog para no quedar bloqueado
    const wd = setTimeout(() => {
      this.procesando = false;
      this.msg('Watchdog: liberé el botón (demora excesiva)');
    }, TIMEOUT_OP + 3000);

    const { nombre, descripcion, tiempo_prep_min, precio } = this.form.getRawValue();
    const tipo = 'plato';

    try {
      this.msg('Paso 1: Validaciones OK');

      // ====== MODO OFFLINE (simula insert + fotos) ======
      if (MODO_OFFLINE_TEST) {
        this.msg('Paso 2: (OFFLINE) simulando insert…');
        await sleep(600);
        const idProd = Math.floor(Math.random()*100000);
        this.msg(`Paso 3: (OFFLINE) producto id=${idProd}`);

        for (let i = 0; i < this.fotos.length; i++) {
          await sleep(400);
          this.msg(`Paso 4.${i+1}: (OFFLINE) foto OK`);
        }

        this.msg('Paso 5: (OFFLINE) TODO OK 🎉');
        this.resetear();
        return;
      }

      // ====== FLUJO REAL con timeouts ======
      this.msg('Paso 2: voy a insertar producto…');
      const idProd = await withTimeout(
        this.productoSrv.guardarProducto({
          nombre: nombre.trim(),
          descripcion: descripcion.trim(),
          tiempo_prep_min: Number(tiempo_prep_min),
          precio: Number(precio),
          tipo,
        }),
        TIMEOUT_OP,
        'insert producto'
      );
      this.msg(`Paso 3: producto id=${idProd}`);

      for (let i = 0; i < this.fotos.length; i++) {
        const archivo = this.fotos[i];
        const mime = archivo.type || 'image/jpeg';
        const ext = mime === 'image/png' ? 'png' : 'jpg';
        const ruta = `${tipo}_${idProd}_${Date.now()}_${i + 1}.${ext}`;

        const url = await withTimeout(
          this.productoSrv.subirFotoAStorage(archivo, ruta),
          TIMEOUT_OP,
          `upload foto ${i+1}`
        );
        await withTimeout(
          this.productoSrv.guardarFotoBD({ id_producto: idProd, url, orden: i + 1 }),
          TIMEOUT_OP,
          `insert foto ${i+1}`
        );
        this.msg(`Paso 4.${i+1}: foto OK`);
      }

      this.msg('Paso 5: TODO OK 🎉');
      this.resetear();
    } catch (e: any) {
      await Haptics.impact({ style: ImpactStyle.Heavy });
      this.msg('ERROR: ' + (e?.message ?? e));
    } finally {
      clearTimeout(wd);
      this.procesando = false;
    }
  }

  private resetear() {
    this.form.reset();
    this.fotos = [];
    this.previews.forEach(u => { try { URL.revokeObjectURL(u); } catch {} });
    this.previews = [];
  }

  ngOnDestroy() {
    for (const u of this.previews) { try { URL.revokeObjectURL(u); } catch {} }
    this.previews = [];
  }

  private async msg(message: string) {
    const t = await this.toast.create({ message, duration: 1600, position: 'top' });
    t.present();
  }
}
