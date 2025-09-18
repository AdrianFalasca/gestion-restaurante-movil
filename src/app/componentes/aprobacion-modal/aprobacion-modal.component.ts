import { Component, Input } from '@angular/core';
import { IonicModule, ModalController } from '@ionic/angular';
import { CommonModule } from '@angular/common';
import { IonHeader, IonToolbar, IonTitle, IonContent, IonButton } from "@ionic/angular/standalone";

@Component({
  selector: 'app-aprobacion-modal',
  templateUrl: './aprobacion-modal.component.html',
  styleUrls: ['./aprobacion-modal.component.scss'],
  imports: [IonHeader, IonToolbar, IonTitle, IonContent, IonButton, IonicModule, CommonModule],
})
export class AprobacionModalComponent {
  @Input() nombre = '';

  constructor(private modalCtrl: ModalController) { }

  cerrar(result: boolean) {
    this.modalCtrl.dismiss(result);
  }


}
