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
    // Esperar a que la plataforma esté lista (plugins y router)
    await this.platform.ready();

    // Inicializar listeners de push (registration, received, actionPerformed)
    await this.push.init();

    // MUY IMPORTANTE: marcar que la app ya puede navegar.
    // Si la abriste tocando una notificación (cold start), esto dispara la navegación pendiente.
    this.push.markAppReady();
  }

  private async configureStatusBar() {
    try {
      // Evitar romper en web
      // (en web no está implementado StatusBar, por eso el try-catch)
      await StatusBar.setOverlaysWebView({ overlay: false });
      await StatusBar.setBackgroundColor({ color: SAOSA_COLORS.saosaOrange });
      await StatusBar.setStyle({ style: Style.Light });
    } catch {
      console.warn('StatusBar no disponible (web o plataforma sin plugin)');
    }
  }
}
