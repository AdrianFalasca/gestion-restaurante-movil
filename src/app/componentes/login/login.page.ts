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
// import { PushNotifications } from '@capacitor/push-notifications';
// import { Preferences } from '@capacitor/preferences';
// import { Capacitor } from '@capacitor/core';

// Tokens service + helper
// import { UserPushTokensService } from 'src/app/servicios/user-push-tokens.service';
// import { rolKey } from 'src/app/utils/roles';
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
  // private pushSvc = inject(UserPushTokensService);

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
    this.errorSignal.set(null);

    try {
      const retorno = await this.usuario.traerUsuarioMail(mail);

      if (retorno.error == null && retorno.data.length > 0) {
        const usuarioEntrante = retorno.data[0] as Usuario;
        console.log('----usuario: ', retorno);

        if (usuarioEntrante.rol == Rol.ClienteRegistrado) {
          if (usuarioEntrante.activo) {
            if (usuarioEntrante.aprobado) {
              await this.auth.comenzarLogueoYPushToken(usuarioEntrante);
            } else {
              this.errorSignal.set("El usuario se encuentra rechazado.");
            }
          } else {
            this.errorSignal.set("El usuario esta en estado pendiente de aprobacion.");
          }
        } else {
          await this.auth.comenzarLogueoYPushToken(usuarioEntrante);
        }
      } else {
        this.errorSignal.set('No se encontró el usuario');
        console.warn('[DEBUG] No se encontró el usuario');
      }
    } catch (error) {
      if (error instanceof Error) {
        this.errorSignal.set(error.message);
      } else if (typeof error === 'string') {
        this.errorSignal.set(error);
      } else {
        this.errorSignal.set('Error desconocido de autenticación');
      }
    }
    finally {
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





  // Login Google
  async handleGoogleLogin() {
    try {
      const user = await this.auth.signInWithGoogle();
      console.log('Signed in with Google:', user);
      // this.toastService.runToast('Signed in with Google: ' + JSON.stringify(user), "success", 40000);
    } catch (error) {
      console.error('Login failed:', error);
      if(error instanceof Error){
        if (error.message.includes('Popup closed')){
        this.toastService.runToast('Se canceló el inicio de sesion con google', "danger");
      } else {
        this.toastService.runToast('No se pudo al Ingresar con google, ' + error, "danger", 7000);
      }
    } else {
      this.toastService.runToast('No se pudo al Ingresar con google, ' + error, "danger", 7000);
    }
    // this.errorSignal.set("" + error);
      // this.toastService.runToast('Error al Ingresar con google : ' + error, "danger", 20000);
    }
  }

  // // Logout Google
  // async handleLogout() {
  //   try {
  //     await this.auth.SocialSignOut();
  //     console.log('Signed out successfully');
  //     this.toastService.runToast('Sesion cerrada', "success", 40000);

  //   } catch (error) {
  //     console.error('no se pudo cerrar sesion, ', error);
  //     // this.toastService.runToast('Logout failed: ' + error, "danger", 40000);
  //   }
  // }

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
