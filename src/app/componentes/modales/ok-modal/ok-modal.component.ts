import { Component, input, output } from '@angular/core';
import { IonButton, IonContent } from "@ionic/angular/standalone";

@Component({
  selector: 'app-ok-modal',
  templateUrl: './ok-modal.component.html',
  styleUrls: ['./ok-modal.component.scss'],
  standalone: true,
  imports: [IonButton]
})
export class OkModalComponent {
  readonly titulo = input<string>();
  readonly mensaje = input<string>();
  readonly botonAceptar = input<string>("Aceptar");
  readonly cerrar = output<void>();

  onCerrar() {
    this.cerrar.emit();
  }

}
