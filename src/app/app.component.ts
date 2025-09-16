import { Component } from '@angular/core';
import { IonApp, IonRouterOutlet } from '@ionic/angular/standalone';
import { StatusBar, Style } from '@capacitor/status-bar';

@Component({
  selector: 'app-root',
  templateUrl: 'app.component.html',
  imports: [IonApp, IonRouterOutlet],
})
export class AppComponent {
  constructor() {
    this.configureStatusBar();
  }

  async configureStatusBar() {
    await StatusBar.setOverlaysWebView({ overlay: false }); // deja que tu app use todo el alto
    await StatusBar.setStyle({ style: Style.Light });      // texto de la barra claro
  }
}
