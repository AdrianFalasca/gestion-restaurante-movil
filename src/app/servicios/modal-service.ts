import { Injectable } from '@angular/core';
import { ModalController } from '@ionic/angular';
import { ConfirmacionModalComponent } from '../componentes/modales/confirmacion-modal/confirmacion-modal.component';


@Injectable({
  providedIn: 'root',
})
export class ModalService {
  constructor(private modalCtrl: ModalController) {}

  async ask(titulo: string, mensaje: string): Promise<boolean> {
    const modal = await this.modalCtrl.create({
      component: ConfirmacionModalComponent,
      componentProps: { titulo, mensaje }
    });


    await modal.present();

    const { data } = await modal.onDidDismiss();
    return data === true; // true si aceptó, false si canceló
  }
}
