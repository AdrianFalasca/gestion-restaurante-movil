import { Component, OnInit, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormBuilder, FormGroup, FormsModule, ReactiveFormsModule, Validators } from '@angular/forms';
import {
  IonContent, IonHeader, IonTitle, IonToolbar, IonItem, IonLabel, IonNote,
  IonButton, IonInput, IonText, IonIcon, IonSpinner, IonGrid, IonRow, IonCol
} from '@ionic/angular/standalone';
import { Router } from '@angular/router';

import { AuthService } from 'src/app/servicios/auth-service';
import { UsuarioService } from 'src/app/servicios/usuario-service';
import { Usuario } from 'src/app/interfaces/interfaces';
import { Rol } from 'src/app/enums/enums';
import { NavbarComponent } from '../navbar/navbar.component';
import { AccesoRapido } from 'src/app/config/accesos-rapidos';
import { IonicModule } from "@ionic/angular";

// Push + Preferences
import { PushNotifications } from '@capacitor/push-notifications';
import { Preferences } from '@capacitor/preferences';
import { Capacitor } from '@capacitor/core';

// Tokens service + helper
import { UserPushTokensService } from 'src/app/servicios/user-push-tokens.service';
import { rolKey } from 'src/app/utils/roles';

@Component({
  selector: 'app-login',
  templateUrl: './login.page.html',
  styleUrls: ['./login.page.scss'],
  standalone: true,
  imports: [
    CommonModule, FormsModule, ReactiveFormsModule,
    NavbarComponent, IonicModule
  ],
})
export class LoginPage implements OnInit {
  miFormulario!: FormGroup;

  // Signals
  isLoading = signal(false);
  errorSignal = signal<string | null>(null);

  // Servicios
  auth = inject(AuthService);
  usuario = inject(UsuarioService);
  private pushSvc = inject(UserPushTokensService);

  // Accesos rápidos
  accesosRapidos = signal<AccesoRapido[]>([]);
  modalAccesos = signal(false);

  // Para no duplicar listeners
  private pushListenersReady = false;

  constructor(private fb: FormBuilder, private router: Router) {}

  ngOnInit() {
    this.miFormulario = this.fb.group({
      email: ['', [Validators.required, Validators.email]],
      contrasenia: ['', [Validators.required, Validators.minLength(6)]],
    });
    this.accesosRapidos.set(this.auth.getAccesosRapidos());
  }

  async enviarFormulario() {
    if (this.miFormulario.invalid) {
      this.miFormulario.markAllAsTouched();
      return;
    }

    const email = this.miFormulario.get('email')!.value;
    const contrasenia = this.miFormulario.get('contrasenia')!.value;

    await this.loguearse(email, contrasenia);

    if (!this.errorSignal()) {
      this.miFormulario.reset();
    }
  }

  async loguearse(mail: string, contrasenia: string) {
    this.isLoading.set(true);

    try {
      const retorno = await this.usuario.traerUsuarioMail(mail);

      if (retorno.error == null && retorno.data.length > 0) {
        const usuarioEntrante = retorno.data[0] as Usuario;
        console.log('----usuario: ', retorno);

        const { data, error } = await this.auth.iniciarSesion(mail, contrasenia);

        if (data) {
          this.errorSignal.set(null);

          console.log('[DEBUG] Llamando guardarPushToken con rol=', usuarioEntrante.rol);
          await this.guardarPushToken(usuarioEntrante.rol).catch(e => {
            console.error('[DEBUG] ERROR guardarPushToken:', e);
          });

          await this.router.navigate(['home']);
        } else {
          this.errorSignal.set(error ?? 'Error desconocido de autenticación');
          console.error('[DEBUG] Error auth:', error ?? 'desconocido');
        }
      } else {
        this.errorSignal.set('No se encontró el usuario');
        console.warn('[DEBUG] No se encontró el usuario');
      }
    } finally {
      this.isLoading.set(false);
    }
  }

  /**
   * Garantiza 1 fila por token:
   * - Si ya hay token => upsert con rol actual (y actualizo push_rol).
   * - Si no hay => pide permiso + register.
   */
  private async guardarPushToken(rol?: Rol) {
    const rk = rolKey(rol);
    if (!rk) return;

    const isNative =
      typeof (Capacitor as any).isNativePlatform === 'function'
        ? (Capacitor as any).isNativePlatform()
        : Capacitor.getPlatform() !== 'web';
    if (!isNative) {
      console.warn('[Push] Web detectado: omito registro.');
      return;
    }

    // 1) ¿Ya existe token? -> SIEMPRE upsert + actualizar rol en Preferences
    const storedToken = (await Preferences.get({ key: 'push_token' })).value;
    if (storedToken) {
      try {
        await Preferences.set({ key: 'push_rol', value: rk });
        await this.pushSvc.upsert(rk, storedToken);
        console.log('[Push] upsert con token existente OK');
      } catch (e) {
        console.error('[Push] upsert existente error:', e);
      }
      return; // no re-registrar
    }

    // 2) No hay token -> registrar: limpiar y volver a agregar listeners SIEMPRE
    try {
      await PushNotifications.removeAllListeners();
    } catch {}

    // 👉 RE-AGREGAR LISTENERS SIEMPRE (sin check de pushListenersReady)
    PushNotifications.addListener('registration', async ({ value }) => {
      try {
        await Preferences.set({ key: 'push_token', value });
        await Preferences.set({ key: 'push_rol', value: rk });
        await this.pushSvc.upsert(rk, value);
        console.log('[Push] registration + upsert OK');
      } catch (e) {
        console.error('[Push] registration handler error:', e);
      }
    });

    PushNotifications.addListener('registrationError', (err) => {
      console.error('[Push] registrationError:', err);
    });

    const perm = await PushNotifications.requestPermissions();
    if (perm.receive !== 'granted') {
      console.warn('[Push] Permiso NO concedido');
      return;
    }

    await Preferences.set({ key: 'push_rol', value: rk });
    await PushNotifications.register();
  }


  ///////////// Acceso rápido////////////////////
  ingresarRapido(a: AccesoRapido) {
    if (!a) return;
    this.miFormulario.patchValue({
      email: a.email ?? '',
      contrasenia: a.password ?? ''
    });
    this.errorSignal.set(null);
  }

  abrirAccesosRapidos() {
    this.modalAccesos.set(true);
  }

  seleccionarPerfil(a: AccesoRapido) {
    this.ingresarRapido(a);
    this.modalAccesos.set(false);
  }
}
