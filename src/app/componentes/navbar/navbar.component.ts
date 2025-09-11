import { Component, inject, OnInit } from '@angular/core';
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
export class NavbarComponent  implements OnInit {
  auth = inject(AuthService);

  constructor() { }

  ngOnInit() {}

  async cerrarSesion()
  {
    const respuesta = await this.auth.cerrarSesion();
  }

}
