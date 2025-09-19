import { Component, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { ReactiveFormsModule, FormBuilder, Validators } from '@angular/forms';
import { IonNote, IonContent, IonItem, IonInput, IonTextarea, IonButton, IonLabel } from '@ionic/angular/standalone';
import { ToastController, LoadingController } from '@ionic/angular';
import { ProductoService } from 'src/app/servicios/producto-service';
import { FotoService } from 'src/app/servicios/foto-service';
import { NavbarComponent } from '../../navbar/navbar.component'; 
import { FotoGaleriaService } from 'src/app/servicios/foto-galeria.service';
import { Haptics, ImpactStyle } from '@capacitor/haptics';


@Component({
  selector: 'app-alta-bebida',
  standalone: true,
  templateUrl: './alta-bebida.page.html',
  styleUrls: ['./alta-bebida.page.scss'],
  imports: [IonLabel, 
    CommonModule, ReactiveFormsModule,
    IonNote, IonContent, IonItem, IonInput, IonTextarea, IonButton,
    NavbarComponent
  ],
})
export class AltaBebidaPage {
  private fb = inject(FormBuilder);
  private productoSrv = inject(ProductoService);
  private fotosSrv = inject(FotoService);
  private toast = inject(ToastController);
  private loading = inject(LoadingController);
  private galeriaSrv = inject(FotoGaleriaService);

  fotos: File[] = [];
  previews: string[] = [];

  form = this.fb.group({
    nombre: ['', [Validators.required, Validators.minLength(2), Validators.maxLength(60)]],
    descripcion: ['', [Validators.required, Validators.minLength(5), Validators.maxLength(300)]],
    tiempo_prep_min: [5, [Validators.required, Validators.min(1), Validators.max(300)]],
    precio: [0, [Validators.required, Validators.min(1)]],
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
  if (this.form.invalid || this.fotos.length !== 3) {
    await Haptics.impact({ style: ImpactStyle.Medium });
    this.msg('Revisá los campos y agregá 3 fotos.');
    return;
  }

  const tipo = 'plato'; // en AltaBebidaPage: 'bebida'
  const nombre = this.form.value.nombre?.trim() ?? '';

  if (await this.productoSrv.existeProducto(nombre, tipo)) {
    this.msg(`Ya existe un ${tipo} con ese nombre en la carta.`);
    return;
  }

  const loading = await this.loading.create({ message: 'Guardando...' });
  await loading.present();
  try {
    const idProd = await this.productoSrv.guardarProducto({
      nombre,
      descripcion: this.form.value.descripcion?.trim() ?? '',
      tiempo_prep_min: Number(this.form.value.tiempo_prep_min),
      precio: Number(this.form.value.precio),
      tipo,
    });

    // subir 3 fotos en orden 1..3
    for (let i = 0; i < this.fotos.length; i++) {
      const archivo = this.fotos[i];
      const ruta = `${tipo}s/${idProd}_${Date.now()}_${i+1}.jpg`;
      const url = await this.productoSrv.subirFotoAStorage(archivo, ruta);
      await this.productoSrv.guardarFotoBD({ id_producto: idProd, url, orden: i + 1 });
    }

    this.msg(`${tipo.charAt(0).toUpperCase()+tipo.slice(1)} guardado con éxito`);
    this.form.reset();
    this.fotos = [];
    this.previews.forEach(u => URL.revokeObjectURL(u));
    this.previews = [];
  } catch (e: any) {
    await Haptics.impact({ style: ImpactStyle.Heavy });
    this.msg(e.message ?? 'Error al guardar');
  } finally {
    loading.dismiss();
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
