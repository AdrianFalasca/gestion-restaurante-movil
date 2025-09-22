import { Component, input, Input, output } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ModalController, IonHeader, IonToolbar, IonTitle, IonContent, IonGrid, IonRow, IonCol, IonButton } from '@ionic/angular/standalone';


@Component({
  selector: 'app-confirmacion-modal',
  templateUrl: './confirmacion-modal.component.html',
  styleUrls: ['./confirmacion-modal.component.scss'],
  standalone: true,
  imports: [IonButton, FormsModule, IonButton],
})
export class ConfirmacionModalComponent {
  readonly titulo = input<string>();
  readonly mensaje = input<string>();
  readonly botonAceptar = input<string>("Aceptar");
  readonly botonCancelar = input<string>("Cancelar");
  readonly cerrar = output<boolean>();

  onCerrar(respuesta: boolean) {
    this.cerrar.emit(respuesta);
  }

}
