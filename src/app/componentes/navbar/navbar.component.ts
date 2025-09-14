import { Component, inject, OnInit, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { IonHeader, IonToolbar, IonTitle, IonButton, IonButtons } from '@ionic/angular/standalone';
import { CommonModule } from '@angular/common';
import { AuthService } from 'src/app/servicios/auth-service';

@Component({
  selector: 'app-navbar',
  templateUrl: './navbar.component.html',
  styleUrls: ['./navbar.component.scss'],
  standalone: true,
  imports: [
    IonButtons,
    IonHeader,
    IonToolbar,
    IonTitle,
    IonButton,
    RouterLink,
    CommonModule
  ],
})
export class NavbarComponent implements OnInit {
  auth = inject(AuthService);

  mostrarCartel = signal(false);

  ngOnInit() {}

  pedirConfirmacionCerrarSesion() {
    this.mostrarCartel.set(true);
  }

  async confirmarCerrarSesion() {
    await this.auth.cerrarSesion();
    this.mostrarCartel.set(false);
  }

  cancelarCerrarSesion() {
    this.mostrarCartel.set(false);
  }
}
