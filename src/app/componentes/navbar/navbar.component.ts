import { Component, inject, OnInit, signal } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { IonHeader, IonToolbar, IonTitle, IonButton, IonButtons, IonIcon } from '@ionic/angular/standalone';
import { Howl } from 'howler';
import { AuthService } from 'src/app/servicios/auth-service';

@Component({
  selector: 'app-navbar',
  templateUrl: './navbar.component.html',
  styleUrls: ['./navbar.component.scss'],
  standalone: true,
  imports: [IonIcon, IonButtons, IonHeader, IonToolbar, IonTitle, IonButton, RouterLink],
})
export class NavbarComponent implements OnInit {
  auth = inject(AuthService);
  router = inject(Router);

  // Modal de confirmación
  mostrarCartel = signal(false);

  // Spinner mientras cierra sesión
  isCerrandoSesion = signal(false);

  // Duración de fallback (ajustá a la duración real del mp3)
  private readonly EXIT_SOUND_MS = 1200;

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
      // 1) Reproducir sonido de salida (resuelve cuando termina o al fallback)
      await this.playExitSound();

      // 2) Cerrar sesión
      await this.auth.cerrarSesion();

      // 3) Navegar a login
      await this.router.navigateByUrl('/login', { replaceUrl: true });

      // (Opcional) dejar un pequeño alargue para que se vea el spinner en la transición
      // await new Promise(r => setTimeout(r, 400));
    } catch (e) {
      console.error(e);
    } finally {
      this.isCerrandoSesion.set(false);
    }
  }

  /** Reproduce el sonido de salida y resuelve al terminar.
   * Tiene fallback por si 'onend' no dispara (pestaña en bg, policies, etc.).
   */
  private playExitSound(): Promise<void> {
    return new Promise<void>((resolve) => {
      let finished = false;

      const done = () => {
        if (!finished) {
          finished = true;
          resolve();
        }
      };

      const sound = new Howl({
        src: ['assets/sounds/saosa-salida.mp3'],
        volume: 1.0,
        html5: true, // usa <audio>, más predecible en web tras un gesto
        onend: done,
        onloaderror: (_id, _err) => done(),
        onplayerror: (_id, _err) => {
          // Si falla por política, intentá desbloquear y reproducir
          try {
            sound.once('unlock', () => sound.play());
          } catch {}
          done(); // no bloquear el logout
        },
      });

      try {
        sound.play();
      } catch {
        done();
      }

      // Fallback de seguridad (ajustá a la duración real del audio)
      setTimeout(done, this.EXIT_SOUND_MS);
    });
  }
}
