import { Component, inject, OnInit, signal } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { IonHeader, IonToolbar, IonTitle, IonButton, IonButtons } from '@ionic/angular/standalone';
import { Howl } from 'howler';
import { AuthService } from 'src/app/servicios/auth-service';
import { Preferences } from '@capacitor/preferences';
import { Rol } from 'src/app/enums/enums';

@Component({
  selector: 'app-navbar',
  templateUrl: './navbar.component.html',
  styleUrls: ['./navbar.component.scss'],
  standalone: true,
  imports: [IonButtons, IonHeader, IonToolbar, IonTitle, IonButton, RouterLink],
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

      // 2) BORRAR de tabla y Preferences ANTES de cerrar sesión
      try {
        // Recupero lo guardado en login
        const storedToken = await Preferences.get({ key: 'push_token' });
        const storedRol   = await Preferences.get({ key: 'push_rol' });

        console.log('[Navbar][DEBUG] token en Preferences:', storedToken.value);
        console.log('[Navbar][DEBUG] rol en Preferences:', storedRol.value);

        const token = storedToken.value ?? null;
        const rol   = (storedRol.value as Rol | null) ?? null;

        if (token && rol) {
          const db = this.auth.supabaseService.supabase;
          const { error } = await db
            .from('user_push_tokens')
            .delete()
            .eq('rol', rol)      // 'duenio' | 'supervisor' | ...
            .eq('token', token); // token de este dispositivo

          if (error) {
            console.error('[Push] delete token error:', error);
          } else {
            console.log(`[Push] delete OK -> rol=${rol}`);
          }
        } else {
          console.warn('[Push] No había rol/token en Preferences (quizás ya estaba limpio).');
        }

        // Limpieza local (idempotente)
        await Preferences.remove({ key: 'push_token' });
        await Preferences.remove({ key: 'push_rol' });
      } catch (e) {
        console.error('[Push] error limpiando token/rol en logout:', e);
      }

      // 3) Cerrar sesión
      await this.auth.cerrarSesion();

      // 4) Navegar a login
      await this.router.navigateByUrl('/login', { replaceUrl: true });

      // (Opcional) pequeño alargue para transición del spinner
      // await new Promise(r => setTimeout(r, 300));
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
