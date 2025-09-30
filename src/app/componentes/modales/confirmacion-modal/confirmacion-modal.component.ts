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
  titulo = input<string>();
  mensaje = input<string>();
  botonAceptar = input<string>("Aceptar");
  botonCancelar = input<string>("Cancelar");
  cerrar = output<boolean>();

  onCerrar(respuesta: boolean) {
    this.cerrar.emit(respuesta);
  }

}
