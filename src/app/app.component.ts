import { Component, OnInit, inject } from '@angular/core';
import { IonApp, IonRouterOutlet } from '@ionic/angular/standalone';
import { StatusBar, Style } from '@capacitor/status-bar';
import { SAOSA_COLORS } from './constantes/colores';
import { PushService } from './servicios/push-service'; // importar el servicio

@Component({
  selector: 'app-root',
  templateUrl: 'app.component.html',
  standalone: true,
  imports: [IonApp, IonRouterOutlet],
})
export class AppComponent implements OnInit {
  private push = inject(PushService); //  inyecto el servicio

  constructor() {
    this.configureStatusBar();
  }

  ngOnInit() {
    this.push.init(); //  icnicio Push Notifications
  }

  async configureStatusBar() {

    // Evita error en web
    if (typeof StatusBar.setOverlaysWebView === 'function') {
      // false -> Hace que la barra de estado NO tape el contenido
      await StatusBar.setOverlaysWebView({ overlay: false });
      // Cambia el color de fondo del notch
      await StatusBar.setBackgroundColor({ color: SAOSA_COLORS.saosaOrange });
      // Cambia el color de los iconos 
      // Dard = íconos claros (o-O?)
      await StatusBar.setStyle({ style: Style.Light });
    } else {
      console.warn('StatusBar plugin no está disponible en esta plataforma');
    }
  }
}
