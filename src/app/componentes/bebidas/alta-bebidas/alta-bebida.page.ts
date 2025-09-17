import { Component, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { ReactiveFormsModule, FormBuilder, Validators } from '@angular/forms';
import {
  IonContent, IonItem, IonInput, IonTextarea, IonButton
} from '@ionic/angular/standalone';
import { ToastController, LoadingController } from '@ionic/angular';
import { ProductoService } from 'src/app/servicios/producto-service';
import { FotoService } from 'src/app/servicios/foto-service';
import { NavbarComponent } from '../../navbar/navbar.component'; 

@Component({
  selector: 'app-alta-bebida',
  standalone: true,
  templateUrl: './alta-bebida.page.html',
  styleUrls: ['./alta-bebida.page.scss'],
  imports: [
    CommonModule, ReactiveFormsModule,
    IonContent, IonItem, IonInput, IonTextarea, IonButton,
    NavbarComponent
  ],
})
export class AltaBebidaPage {
  private fb = inject(FormBuilder);
  private productoSrv = inject(ProductoService);
  private fotosSrv = inject(FotoService);
  private toast = inject(ToastController);
  private loading = inject(LoadingController);

  fotos: File[] = [];
  previews: string[] = [];

  form = this.fb.group({
    nombre: ['', [Validators.required, Validators.minLength(2), Validators.maxLength(60)]],
    descripcion: ['', [Validators.required, Validators.minLength(5), Validators.maxLength(300)]],
    tiempo_prep_min: [5, [Validators.required, Validators.min(1), Validators.max(300)]],
    precio: [0, [Validators.required, Validators.min(1)]],
  });

  get f() { return this.form.controls; }

  async tomarFoto() {
    if (this.fotos.length >= 3) return this.msg('Solo se permiten 3 fotos');
    const file = await this.fotosSrv.tomarFoto();
    this.fotos.push(file);
    const url = URL.createObjectURL(file);
    this.previews.push(url);
  }

  quitarFoto(i: number) {
    try { URL.revokeObjectURL(this.previews[i]); } catch {}
    this.previews.splice(i, 1);
    this.fotos.splice(i, 1);
  }

  async guardar() {
    if (this.form.invalid || this.fotos.length !== 3) {
      return this.msg('Revisá los datos y cargá exactamente 3 fotos');
    }

    const load = await this.loading.create({ message: 'Guardando…' });
    await load.present();

    try {
      // tipo = 'bebida'
      const tipoBebidaId = await this.productoSrv.getTipoProductoId('bebida');

      const existe = await this.productoSrv.existeEnCarta(
        tipoBebidaId,
        this.f.nombre.value!.trim()
      );
      if (existe) throw new Error('Ya existe una bebida con ese nombre');

      const idProducto = await this.productoSrv.crearProducto({
        id_tipo_producto: tipoBebidaId,
        nombre: this.f.nombre.value!.trim(),
        descripcion: this.f.descripcion.value!.trim(),
        tiempo_prep_min: Number(this.f.tiempo_prep_min.value),
        precio: Number(this.f.precio.value),
      });

      // Guardar 3 fotos en Storage y BD
      for (let i = 0; i < this.fotos.length; i++) {
        const ruta = `bebidas/${idProducto}/foto_${i + 1}.jpg`; // 👈 cambia path a 'bebidas'
        const url = await this.productoSrv.subirFoto(this.fotos[i], ruta);
        await this.productoSrv.guardarFotoBD({ id_producto: idProducto, url, orden: i + 1 });
      }

      this.form.reset({ tiempo_prep_min: 5, precio: 0 });
      for (const u of this.previews) { try { URL.revokeObjectURL(u); } catch {} }
      this.previews = [];
      this.fotos = [];
      this.msg('Bebida guardada con éxito');
    } catch (e: any) {
      console.error('[ALTA BEBIDA] error', e);
      this.msg(e?.message || 'Error al guardar');
    } finally {
      load.dismiss();
    }
  }

  ngOnDestroy() {
    for (const u of this.previews) { try { URL.revokeObjectURL(u); } catch {} }
    this.previews = [];
  }

  private async msg(message: string) {
    const t = await this.toast.create({ message, duration: 1800, position: 'top' });
    t.present();
  }
}
