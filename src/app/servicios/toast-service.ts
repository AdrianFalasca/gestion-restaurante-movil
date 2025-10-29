import { inject, Injectable } from '@angular/core';
import { ToastController } from '@ionic/angular';

@Injectable({
  providedIn: 'root'
})
export class ToastService {
  private toastController= inject(ToastController);
  

  async runToast(message: string, color: string = 'primary', duracion: number = 3000) {
    const toast = await this.toastController.create({
      message,
      duration: duracion,
      position: 'bottom',
      color,
      buttons: [
        {
          text: 'Cerrar',
          role: 'cancel',
        },
      ],
    });
    await toast.present();
  }
}
