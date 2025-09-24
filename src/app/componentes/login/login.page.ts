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

  // Accesos rápidos
  accesosRapidos = signal<AccesoRapido[]>([]);
  modalAccesos = signal(false);

  // Para no duplicar listeners
  private pushListenersReady = false;

  constructor(private fb: FormBuilder, private router: Router) { }

  ngOnInit() {
    this.miFormulario = this.fb.group({
      email: ['', [Validators.required, Validators.email]],
      contrasenia: ['', [Validators.required, Validators.minLength(6)]],
    });

    // Acceso rápido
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

        if (usuarioEntrante.rol === Rol.ClienteRegistrado) {
          // Si esta activo => no esta en espera de aprobacion
          if (usuarioEntrante.activo) {
            if (usuarioEntrante.aprobado) {
              const { data, error } = await this.auth.iniciarSesion(mail, contrasenia);
              console.log('[Login] iniciarSesion (cliente registrado) ->', { data, error });

              if (data) {
                this.errorSignal.set(null);

                // guardar (rol, token) tras login OK
                console.log('[DEBUG] Llamando guardarPushToken con rol=', usuarioEntrante.rol);
                await this.guardarPushToken(usuarioEntrante.rol).catch(e => {
                  console.error('[DEBUG] ERROR guardarPushToken:', e);
                });

                await this.router.navigate(['home']);
                
              } else { //si esta desaprovado
                this.errorSignal.set(error ?? 'Error desconocido de autenticación');
                console.error('[DEBUG] Error auth:', error ?? 'desconocido');
              }
            } else {
              this.errorSignal.set('acceso restringido.');
              console.error('[DEBUG] Error auth:', 'desconocido');
            }
          } else { // Esta en espera de ser aprobado o rechazado
            this.errorSignal.set('Necesita pedir aprobación para poder ingresar.');
            console.warn('[DEBUG] ClienteRegistrado NO aprobado.');
          }
        } else {
          const { data, error } = await this.auth.iniciarSesion(mail, contrasenia);
          console.log('[Login] iniciarSesion (otro rol) ->', { data, error });

          if (data) {
            this.errorSignal.set(null);

            // guardar (rol, token) tras login OK
            console.log('[DEBUG] Llamando guardarPushToken con rol=', usuarioEntrante.rol);
            await this.guardarPushToken(usuarioEntrante.rol).catch(e => {
              console.error('[DEBUG] ERROR guardarPushToken:', e);
            });

            await this.router.navigate(['home']);
          } else if (error) {
            this.errorSignal.set(error);
            console.error('[DEBUG] Error auth:', error);
          } else {
            this.errorSignal.set('Error desconocido de autenticación');
            console.error('[DEBUG] Error auth desconocido');
          }
        }
      } else {
        if (retorno.error) {
          let nuevoError = '';
          switch (retorno.error.message) {
            case 'Invalid login credentials':
              nuevoError = 'Usuario o contraseña incorrectos';
              break;
            case 'Email not confirmed':
              nuevoError = 'Debes confirmar tu correo antes de ingresar';
              break;
            case 'User already registered':
              nuevoError = 'Este correo ya está registrado';
              break;
            default:
              nuevoError = 'Error de autenticación: ' + retorno.error.message;
          }
          console.log('error', retorno.error);
          this.errorSignal.set(nuevoError);
          console.error('[DEBUG] retorno.error:', retorno.error.message);
        } else {
          this.errorSignal.set('No se encontró el usuario');
          console.warn('[DEBUG] No se encontró el usuario');
        }
      }
    } finally {
      this.isLoading.set(false);
    }
  }

  /**
   * Registra notificaciones, escucha 'registration' y guarda (rol, token) + Preferences.
   */
  private async guardarPushToken(rol?: Rol) {
    console.log('[DEBUG] guardarPushToken() llamado con rol=', rol);

    if (!rol) {
      console.warn('[DEBUG] Usuario sin rol, no guardo token');
      return;
    }

    // Listeners primero (una sola vez)
    if (!this.pushListenersReady) {
      this.pushListenersReady = true;

      PushNotifications.addListener('registration', async (token) => {
        console.log('[DEBUG] registration OK -> token=', token.value.substring(0, 20), '...');

        try {
          // Guardar en Preferences
          await Preferences.set({ key: 'push_token', value: token.value });
          await Preferences.set({ key: 'push_rol', value: rol as unknown as string });

          const storedToken = await Preferences.get({ key: 'push_token' });
          const storedRol = await Preferences.get({ key: 'push_rol' });
          console.log('[DEBUG] Preferences -> token=', storedToken.value?.substring(0, 20), '..., rol=', storedRol.value);

          // Guardar en Supabase
          const db = this.auth.supabaseService.supabase;
          const { data, error } = await db
            .from('user_push_tokens')
            .upsert({ rol, token: token.value }, { onConflict: 'rol,token' })
            .select();

          if (error) {
            console.error('[Push] upsert error:', error);
          } else {
            console.log('[Push] upsert OK -> filas=', data?.length ?? 0, data);
          }
        } catch (e: any) {
          console.error('[Push] error guardando token:', e);
        }
      });

      PushNotifications.addListener('registrationError', (err) => {
        console.error('[Push] registrationError:', err);
      });
    } else {
      console.log('[DEBUG] Listeners ya estaban listos (no duplico).');
    }

    // Pedir permisos y registrar
    const perm = await PushNotifications.requestPermissions();
    console.log('[DEBUG] requestPermissions ->', perm);
    if (perm.receive !== 'granted') {
      console.warn('[DEBUG] Permiso NO concedido');
      return;
    }

    console.log('[DEBUG] Llamando a PushNotifications.register()');
    await PushNotifications.register();
  }

  ///////////// Acceso rápido////////////////////
  ingresarRapido(a: AccesoRapido) {
    if (!a) return;
    try {
      this.miFormulario.patchValue({
        email: a.email ?? '',
        contrasenia: a.password ?? ''
      });
      this.errorSignal.set(null);
    } catch { }
  }

  abrirAccesosRapidos() {
    this.modalAccesos.set(true);
  }

  seleccionarPerfil(a: AccesoRapido) {
    this.ingresarRapido(a);
    this.modalAccesos.set(false);
  }
}
