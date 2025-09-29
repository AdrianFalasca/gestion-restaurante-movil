import { Component, inject, OnInit, signal } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { IonHeader, IonToolbar, IonButton, IonButtons } from '@ionic/angular/standalone';
import { Howl } from 'howler';
import { AuthService } from 'src/app/servicios/auth-service';
import { Preferences } from '@capacitor/preferences';
import { UserPushTokensService } from 'src/app/servicios/user-push-tokens.service';
import { PushService } from 'src/app/servicios/push-service';
import { ConfirmacionModalComponent } from 'src/app/componentes/modales/confirmacion-modal/confirmacion-modal.component';

/**
 * Componente Navbar
 * 
 * Componente reutilizable para mostrar el navbar
 */
@Component({
  selector: 'app-navbar',
  templateUrl: './navbar.component.html',
  styleUrls: ['./navbar.component.scss'],
  standalone: true,
  imports: [IonButtons, IonHeader, IonToolbar, IonButton, RouterLink],
})
export class NavbarComponent implements OnInit {
  auth = inject(AuthService);
  router = inject(Router);
  private pushSvc = inject(UserPushTokensService);

  mostrarCartel = signal(false);
  isCerrandoSesion = signal(false);

  private readonly EXIT_SOUND_MS = 1200;

  private push = inject(PushService); 


  ngOnInit() {}

  pedirConfirmacionCerrarSesion() {
    this.mostrarCartel.set(true);
  }

  cancelarCerrarSesion() {
    this.mostrarCartel.set(false);
  }

  async confirmarCerrarSesion() {
    this.mostrarCartel.set(false);
    this.isCerrandoSesion.set(true);

    try {
      await this.playExitSound();

      try {
        const token = (await Preferences.get({ key: 'push_token' })).value;

        console.log('[Navbar][DEBUG] token en Preferences:', token?.substring(0, 20), '...');

        if (token) {
          await this.pushSvc.removeByToken(token); // borrar por token
          console.log('[Push] delete OK por token');
        } else {
          console.warn('[Push] No había token en Preferences.');
        }

        await Preferences.remove({ key: 'push_token' });
        await Preferences.remove({ key: 'push_rol' });

        await Preferences.remove({ key: 'push_uid' }); // agregar

      } catch (e) {
        console.error('[Push] error limpiando token en logout:', e);
      }

      await this.auth.cerrarSesion();
      await this.router.navigateByUrl('/login', { replaceUrl: true });

      this.push.ensureListeners();



    } catch (e) {
      console.error(e);
    } finally {
      this.isCerrandoSesion.set(false);
    }
  }

  private playExitSound(): Promise<void> {
    return new Promise<void>((resolve) => {
      let finished = false;
      const done = () => { if (!finished) { finished = true; resolve(); } };

      const sound = new Howl({
        src: ['assets/sounds/saosa-salida.mp3'],
        volume: 1.0,
        html5: true,
        onend: done,
        onloaderror: () => done(),
        onplayerror: () => { try { sound.once('unlock', () => sound.play()); } catch {} done(); }
      });

      try { sound.play(); } catch { done(); }
      setTimeout(done, this.EXIT_SOUND_MS);
    });
  }

}
