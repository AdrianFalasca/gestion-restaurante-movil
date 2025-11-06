import { Component, OnInit, inject } from '@angular/core';
import { IonApp, IonRouterOutlet, Platform } from '@ionic/angular/standalone';
import { StatusBar, Style } from '@capacitor/status-bar';
import { App as CapacitorApp } from '@capacitor/app';
import { SAOSA_COLORS } from './constantes/colores';
import { PushService } from './servicios/push-service';

import { ReservasService } from './servicios/reservas-service';

import { AuthService } from './servicios/auth-service';
// import { SocialLoginService } from './servicios/social-login-service';


@Component({
  selector: 'app-root',
  templateUrl: 'app.component.html',
  standalone: true,
  imports: [IonApp, IonRouterOutlet],
})
export class AppComponent implements OnInit {
  private push = inject(PushService);
  private platform = inject(Platform);

  private reservas = inject(ReservasService);

  private authService = inject(AuthService);
  // private socialLoginService = inject(SocialLoginService);


  constructor() {
    this.push.ensureListeners();
    CapacitorApp.addListener('appStateChange', ({ isActive }) => {
      if (isActive) this.push.ensureListeners();
    });
  }

  async ngOnInit() {


    /*setInterval(() => {
    this.reservas.expirarVencidas().catch(() => {});
  }, 120000); // cada 2 min checkea la reserva */
               
    await this.initializeSocialLogin();


    document.documentElement.setAttribute('data-theme', 'dark');
    // 1) Esperar a que la plataforma y los plugins estén listos
    await this.platform.ready();

    // 2) Status bar (ya con plataforma lista)
    await this.configureStatusBar();

    // 3) Inicializa permisos, registro FCM y canal local
    await this.push.init();

    // 4) Habilita navegación diferida (taps en noti con la app cerrada)
    this.push.markAppReady();

    // 5) Por si hubo un reload/login y la push llegó en el medio
    this.push.ensureListeners();

    console.log("AppComponents inicializado");
  }

  private async configureStatusBar() {
    try {
      await StatusBar.setOverlaysWebView({ overlay: false });
      await StatusBar.setBackgroundColor({ color: SAOSA_COLORS.saosaOrange });
      await StatusBar.setStyle({ style: Style.Dark });
    } catch {
      console.warn('StatusBar no disponible (web o plataforma sin plugin)');
    }
  }

  private async initializeSocialLogin() {
    await this.authService.initializeSocialLogin();
    // Listen to auth state changes
    // this.socialLoginService.onAuthStateChange((event, session) => {
    //   if (event === 'SIGNED_IN') {
    //     console.log('User signed in:', session.user);
    //     // Redirect to authenticated area
    //   } else if (event === 'SIGNED_OUT') {
    //     console.log('User signed out');
    //     // Redirect to login
    //   }
    // });
}
}
