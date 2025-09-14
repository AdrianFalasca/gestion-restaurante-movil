import { Component, inject, OnInit, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { IonHeader, IonToolbar, IonTitle, IonButton, IonButtons } from '@ionic/angular/standalone';
import { AuthService } from 'src/app/servicios/auth-service';

@Component({
  selector: 'app-navbar',
  templateUrl: './navbar.component.html',
  styleUrls: ['./navbar.component.scss'],
  standalone: true,
  imports: [IonButtons, IonHeader, IonToolbar, IonTitle, IonButton, RouterLink],
})
export class NavbarComponent implements OnInit {
  auth = inject(AuthService);

  // Modal de confirmación
  mostrarCartel = signal(false);

  // Spinner mientras cierra sesión
  isCerrandoSesion = signal(false);

  ngOnInit() {}

  pedirConfirmacionCerrarSesion() {
    this.mostrarCartel.set(true);
  }

  cancelarCerrarSesion() {
    this.mostrarCartel.set(false);
  }

  async confirmarCerrarSesion() {
    // Oculto el modal y muestro spinner
    this.mostrarCartel.set(false);
    this.isCerrandoSesion.set(true);
    try {
      await this.auth.cerrarSesion();

      // UN ALARGUE PARA Q SE VEA UN POCO EL SPINNER DE SALIDA 
      // UN ALARGUE PARA Q SE VEA UN POCO EL SPINNER DE SALIDA  await new Promise(r => setTimeout(r, 2000));

      await new Promise(r => setTimeout(r, 2000));
    } catch (e) {
      console.error(e);
    } finally {
      this.isCerrandoSesion.set(false);
    }
  }
}
