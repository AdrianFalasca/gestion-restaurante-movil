import { Component, OnInit, inject } from '@angular/core';
import { IonApp, IonRouterOutlet, Platform } from '@ionic/angular/standalone';
import { StatusBar, Style } from '@capacitor/status-bar';
import { SAOSA_COLORS } from './constantes/colores';
import { PushService } from './servicios/push-service';

@Component({
  selector: 'app-root',
  templateUrl: 'app.component.html',
  standalone: true,
  imports: [IonApp, IonRouterOutlet],
})
export class AppComponent implements OnInit {
  private push = inject(PushService);
  private platform = inject(Platform);

  constructor() {
    this.configureStatusBar();
  }

  async ngOnInit() {
    // Esperar a que la plataforma y los plugins estén listos
    await this.platform.ready();

    // Inicializa permisos, registro FCM y canal local
    await this.push.init();

    // Habilita navegación diferida (taps en noti con la app cerrada)
    this.push.markAppReady();
  }

  private async configureStatusBar() {
    try {
      await StatusBar.setOverlaysWebView({ overlay: false });
      await StatusBar.setBackgroundColor({ color: SAOSA_COLORS.saosaOrange });
      await StatusBar.setStyle({ style: Style.Light });
    } catch {
      console.warn('StatusBar no disponible (web o plataforma sin plugin)');
    }
  }
}
