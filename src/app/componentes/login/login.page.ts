import { Component, OnInit, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormBuilder, FormGroup, FormsModule, ReactiveFormsModule, Validators } from '@angular/forms';
import {
  IonContent, IonHeader, IonTitle, IonToolbar, IonItem, IonLabel, IonNote,
  IonButton, IonInput, IonText, IonIcon, IonSpinner, IonGrid, IonRow, IonCol
} from '@ionic/angular/standalone';
import { Router, RouterLink } from '@angular/router';

import { AuthService } from 'src/app/servicios/auth-service';
import { UsuarioService } from 'src/app/servicios/usuario-service';
import { Usuario } from 'src/app/interfaces/interfaces';
import { Rol } from 'src/app/enums/enums';
import { NavbarComponent } from '../../comp-reutilizables/navbar/navbar.component';
import { AccesoRapido } from 'src/app/config/accesos-rapidos';
import { IonicModule } from "@ionic/angular";

// Push + Preferences
import { PushNotifications } from '@capacitor/push-notifications';
import { Preferences } from '@capacitor/preferences';
import { Capacitor } from '@capacitor/core';

// Tokens service + helper
import { UserPushTokensService } from 'src/app/servicios/user-push-tokens.service';
import { rolKey } from 'src/app/utils/roles';
import { PushService } from 'src/app/servicios/push-service';
import { SocialLoginService } from 'src/app/servicios/social-login-service';
import { ToastService } from 'src/app/servicios/toast-service';


@Component({
  selector: 'app-login',
  templateUrl: './login.page.html',
  styleUrls: ['./login.page.scss'],
  standalone: true,
  imports: [
    CommonModule, FormsModule, ReactiveFormsModule,
    NavbarComponent, IonicModule, RouterLink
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

  private push = inject(PushService);   //  agregado

  private registrationHooked = false;

  // Accesos rápidos
  accesosRapidos = signal<AccesoRapido[]>([]);
  modalAccesos = signal(false);

  socialLoginService = inject(SocialLoginService);
  toastService = inject(ToastService);




  constructor(private fb: FormBuilder, private router: Router) { }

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

        if (usuarioEntrante.rol == Rol.ClienteRegistrado) {
          if (usuarioEntrante.activo) {
            if (usuarioEntrante.aprobado) {
              await this.comenzarLogueoYPushToken(usuarioEntrante);
            } else {
              this.errorSignal.set("El usuario se encuentra rechazado.");
            }
          } else {
            this.errorSignal.set("El usuario esta en estado pendiente de aprobacion.");
          }
        } else {
          await this.comenzarLogueoYPushToken(usuarioEntrante);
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
   * - Si ya hay token => upsert con rol + usuario_id actuales (y actualizo push_rol).
   * - Si no hay => pide permiso + register y guarda (rol, token, usuario_id).
   */
  // En LoginPage

  // En LoginPage:

  // ...

  async comenzarLogueoYPushToken(usuarioEntrante: Usuario) {
    const { data, error } = await this.auth.iniciarSesion(usuarioEntrante.mail!, usuarioEntrante.contrasenia!);

    if (data) {
      this.errorSignal.set(null);

      console.log('[DEBUG] Llamando guardarPushToken con rol=', usuarioEntrante.rol);
      await this.guardarPushToken(usuarioEntrante.rol, usuarioEntrante.id).catch(e => {
        console.error('[DEBUG] ERROR guardarPushToken:', e);
      });

      await this.router.navigate(['home']);

      this.push.ensureListeners();


    } else {
      this.errorSignal.set(error ?? 'Error desconocido de autenticación');
      console.error('[DEBUG] Error auth:', error ?? 'desconocido');
    }
  }

  private async guardarPushToken(rol?: Rol, usuarioId?: number) {
    const rk = rolKey(rol);
    if (!rk || !usuarioId) return;

    // Solo nativo (Android/iOS)
    const isNative =
      typeof (Capacitor as any).isNativePlatform === 'function'
        ? (Capacitor as any).isNativePlatform()
        : Capacitor.getPlatform() !== 'web';
    if (!isNative) return;

    // 0) Guardar SIEMPRE el estado actual para que el listener lo lea “fresco”
    await Preferences.set({ key: 'push_rol', value: rk });
    await Preferences.set({ key: 'push_uid', value: String(usuarioId) });

    // 1) Si ya hay token en el device → reemplazar fila por token (delete+insert)
    const storedToken = (await Preferences.get({ key: 'push_token' })).value;
    if (storedToken) {
      await this.pushSvc.replaceByToken(rk, storedToken, usuarioId);
      console.log('[Push] replaceByToken con token existente OK');
      return;
    }

    // 2) No hay token → registrarse y, cuando llegue, reemplazar por token
    this.push.ensureListeners(); // garantía de listeners de FG/BG

    if (!this.registrationHooked) {
      PushNotifications.addListener('registration', async ({ value }) => {
        try {
          // 🔑 LEER SIEMPRE LOS VALORES ACTUALES (evita rol/uid viejos por closure)
          const rkNow = (await Preferences.get({ key: 'push_rol' })).value ?? '';
          const uidRaw = (await Preferences.get({ key: 'push_uid' })).value ?? '';
          const uidNow = Number(uidRaw);

          // Guardar token para próximos logins
          await Preferences.set({ key: 'push_token', value });

          // Reemplazar fila con el estado actual
          await this.pushSvc.replaceByToken(rkNow, value, uidNow);
          console.log('[Push] registration + replaceByToken OK (fresh prefs)', { rkNow, uidNow });
        } catch (e) {
          console.error('[Push] registration handler error:', e);
        }
      });

      PushNotifications.addListener('registrationError', (err) => {
        console.error('[Push] registrationError:', err);
      });

      this.registrationHooked = true;
    }

    const perm = await PushNotifications.requestPermissions();
    if (perm.receive !== 'granted') {
      console.warn('[Push] Permiso NO concedido');
      return;
    }


    await PushNotifications.register();

    // segunda garantía por si el WebView cambió de estado durante register()
    this.push.ensureListeners();
  }

  // Login Google
  async handleGoogleLogin() {
    try {
      const user = await this.socialLoginService.signInWithGoogle();
      console.log('Signed in with Google:', user);
      // this.toastService.runToast('Signed in with Google: ' + JSON.stringify(user), "success", 40000);
    } catch (error) {
      console.error('Login failed:', error);
      // this.toastService.runToast('Login failed: ' + JSON.stringify(error), "danger", 40000);
    }
  }

  // Logout Google
  async handleLogout() {
    try {
      await this.socialLoginService.signOut();
      console.log('Signed out successfully');
      this.toastService.runToast('Signed out successfully', "success", 40000);

    } catch (error) {
      console.error('Logout failed:', error);
      this.toastService.runToast('Logout failed: ' + error, "danger", 40000);
    }
  }

  ///////////// Acceso rápido ////////////////////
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
