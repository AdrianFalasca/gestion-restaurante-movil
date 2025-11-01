import { Component, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import {
  IonContent, IonList, IonItem, IonLabel, IonDatetime,
  IonButton, IonNote, ToastController
} from '@ionic/angular/standalone';
import { AuthService } from 'src/app/servicios/auth-service';
import { ReservasService } from 'src/app/servicios/reservas-service';
import { Rol } from 'src/app/enums/enums';

@Component({
  standalone: true,
  selector: 'app-reservas-cliente',
  imports: [CommonModule, FormsModule, IonContent, IonList, IonItem, IonLabel, IonDatetime, IonButton, IonNote],
  templateUrl: './reservas-cliente.page.html'
})
export class ReservasClientePage {
  private auth = inject(AuthService);
  private reservas = inject(ReservasService);
  private toast = inject(ToastController);

  // una sola fecha/hora
  r = signal<string>('');   // ISO string
  creando = signal(false);

  get esClienteRegistrado(): boolean {
    return this.auth.usuarioActual?.rol === Rol.ClienteRegistrado;
  }

  private async toastMsg(msg: string, color: 'success'|'danger'|'warning' = 'warning') {
    (await this.toast.create({ message: msg, duration: 2200, color })).present();
  }

  async crearUna() {
    if (!this.esClienteRegistrado) {
      return this.toastMsg('Sólo clientes registrados pueden reservar', 'danger');
    }
    if (!this.r()) {
      return this.toastMsg('Elegí fecha y hora', 'warning');
    }

    const f = new Date(this.r()!);
    const now = new Date();
    if (!(f > now)) {
      return this.toastMsg('La reserva debe ser a futuro', 'danger');
    }

    try {
      this.creando.set(true);
      await this.reservas.crear(f.toISOString());
      await this.toastMsg('Reserva solicitada. Te avisamos cuando la confirmen.', 'success');
      // limpiar el selector
      this.r.set('');
    } catch (e: any) {
      this.toastMsg(e?.message ?? 'Error creando la reserva', 'danger');
    } finally {
      this.creando.set(false);
    }
  }
}
