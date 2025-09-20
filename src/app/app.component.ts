import { Component, OnInit, inject } from '@angular/core';
import { IonApp, IonRouterOutlet } from '@ionic/angular/standalone';
import { StatusBar, Style } from '@capacitor/status-bar';
import { SAOSA_COLORS } from './constantes/colores';
import { PushService } from './servicios/push-service'; // 👈 importa el servicio

@Component({
  selector: 'app-root',
  templateUrl: 'app.component.html',
  imports: [IonApp, IonRouterOutlet],
  standalone: true,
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
    await StatusBar.setOverlaysWebView({ overlay: false });
    await StatusBar.setBackgroundColor({ color: SAOSA_COLORS.saosaOrange });
    await StatusBar.setStyle({ style: Style.Light });
  }
}
