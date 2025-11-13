import { Component, OnInit, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { AbstractControl, FormBuilder, FormGroup, FormsModule, ReactiveFormsModule, ValidationErrors, Validators } from '@angular/forms';
import {
  IonContent, IonTitle, IonToolbar, IonInput, IonItem, IonNote, IonButton,
  IonImg, IonList, IonSelect, IonSelectOption
} from '@ionic/angular/standalone';
import { Router } from '@angular/router';
import { Rol } from 'src/app/enums/enums';
import { Usuario } from 'src/app/interfaces/interfaces';
import { AuthService } from 'src/app/servicios/auth-service';
import { UsuarioService } from 'src/app/servicios/usuario-service';
import { FotoService } from 'src/app/servicios/foto-service';
import { DniScannerService } from 'src/app/servicios/dni-scanner.service';
import { NavbarComponent } from '../../comp-reutilizables/navbar/navbar.component';

import { PushService } from 'src/app/servicios/push-service';
import { lastValueFrom } from 'rxjs';

import { addIcons } from 'ionicons';
import { personOutline, homeOutline, settingsOutline, cameraOutline, scanOutline, saveOutline, logInOutline } from 'ionicons/icons';
import { ToastComponent } from '../../comp-reutilizables/toast/toast.component';
import { EmailService } from 'src/app/servicios/email-service';
import { ConfirmacionModalComponent } from '../modales/confirmacion-modal/confirmacion-modal.component';
import { IonicModule } from "@ionic/angular";

import { PushNotifications } from '@capacitor/push-notifications';
import { Preferences } from '@capacitor/preferences';
import { Capacitor } from '@capacitor/core';

import { UserPushTokensService } from 'src/app/servicios/user-push-tokens.service';
import { rolKey } from 'src/app/utils/roles';
import { ToastService } from 'src/app/servicios/toast-service';

addIcons({
  'person-outline': personOutline,
  'home-outline': homeOutline,
  'settings-outline': settingsOutline,
  'camera-outline': cameraOutline,
  'scan-outline': scanOutline,
  'save-outline': saveOutline,
  'log-in-outline': logInOutline
});

@Component({
  selector: 'app-registro',
  standalone: true,
  templateUrl: './registro.page.html',
  styleUrls: ['./registro.page.scss'],
  imports: [
    CommonModule, FormsModule, ReactiveFormsModule,
    NavbarComponent,
    ToastComponent,
    ConfirmacionModalComponent,
    IonicModule
  ],
})
export class RegistroPage implements OnInit {
  customSelectOptions = { cssClass: 'my-custom-select-class' };

  activarGoogle = false;

  // Modal confirmación
  titulo = '';
  mensaje = '';
  mostrarModalConfirm = false;

  miFormulario!: FormGroup;
  rol: Rol | null = null;

  // Servicios
  auth = inject(AuthService);
  us = inject(UsuarioService);
  fotoService = inject(FotoService);
  dniScanner = inject(DniScannerService);
  push = inject(PushService);
  toastService = inject(ToastService);

  // Push tokens
  private pushSvc = inject(UserPushTokensService);
  private registrationHooked = false;

  error = signal<string>('');
  hayError = false;
  isProcesando = signal(false);

  nuevoUsuario: Usuario | null = null;
  foto: File | null = null;
  fotoUrl: string | null = "assets/imgs/userAnon.png";

  // Mail
  emailDestinatario: string = "";
  emailAsunto: string = "Bienvenido a Saosa App";
  emailMensajeviejo: string = "Usted ha sido creado como usuario del sistema saosaApp. \nActualmente se encuentra en estado de pendiente de aprobación. \nAnte cualquier cambio del estadod e su cuenta se le notificará por este medio. \nGracias. \nEquipo de Saosa App";
  emailMensaje: string = "";
  googleLoginEnabled = signal<boolean>(false);

  // Toast:
  toasts: { id: number; mensaje: string; tipo: 'success' | 'danger' | 'info'; duracion: number }[] = [];
  private nextId = 0;

  constructor(private fb: FormBuilder, private router: Router, private emailService: EmailService,) { }

  ngOnInit() {
    document.documentElement.setAttribute('data-theme', 'dark');

    // (Opcional) inicializar push si no lo hacés en app.component.ts
    this.push.init().catch(err => console.warn('[Push] init error:', err));

    this.miFormulario = this.fb.group({
      nombre: ['', [Validators.required, Validators.pattern(/^[a-zA-ZáéíóúÁÉÍÓÚñÑ\s]+$/), Validators.minLength(3)]],
      apellido: ['', [Validators.required, Validators.pattern(/^[a-zA-ZáéíóúÁÉÍÓÚñÑ\s]+$/), Validators.minLength(3)]],
      documento: ['', [Validators.required, Validators.pattern(/^[0-9]{8}$/)]], // 8 dígitos exactos
      rol: ['', [Validators.required]],
      email: ['', [Validators.required, Validators.email]],
      contrasenia: ['', [Validators.required, Validators.minLength(6)]],
      contraseniaDos: ['', [Validators.required, this.contraseñasCoinciden]],
    });

    // Alternar validaciones según rol
    this.miFormulario.get('rol')?.valueChanges.subscribe(value => {
      if (value === Rol.ClienteAnonimo) {
        this.miFormulario.get('email')?.clearValidators();
        this.miFormulario.get('contrasenia')?.clearValidators();
        this.miFormulario.get('contraseniaDos')?.clearValidators();
        this.miFormulario.get('apellido')?.clearValidators();
        this.miFormulario.get('documento')?.clearValidators();
      } else {
        this.miFormulario.get('email')?.setValidators([Validators.required, Validators.email]);
        this.miFormulario.get('documento')?.setValidators([Validators.required, Validators.pattern(/^[0-9]{8}$/)]);
        if (this.googleLoginEnabled()) {
          this.miFormulario.get('nombre')?.clearValidators();
          this.miFormulario.get('apellido')?.clearValidators();
          this.miFormulario.get('contrasenia')?.clearValidators();
          this.miFormulario.get('contraseniaDos')?.clearValidators();
        } else {
          this.miFormulario.get('nombre')?.setValidators([Validators.required, Validators.pattern(/^[a-zA-ZáéíóúÁÉÍÓÚñÑ\s]+$/), Validators.minLength(3)]);
          this.miFormulario.get('apellido')?.setValidators([Validators.required, Validators.pattern(/^[a-zA-ZáéíóúÁÉÍÓÚñÑ\s]+$/), Validators.minLength(3)]);
          this.miFormulario.get('contrasenia')?.setValidators([Validators.required, Validators.minLength(6)]);
          this.miFormulario.get('contraseniaDos')?.setValidators([Validators.required, this.contraseñasCoinciden]);
        }
      }
      this.miFormulario.get('documento')?.updateValueAndValidity();
      this.miFormulario.get('email')?.updateValueAndValidity();
      this.miFormulario.get('contrasenia')?.updateValueAndValidity();
      this.miFormulario.get('contraseniaDos')?.updateValueAndValidity();
      this.miFormulario.get('nombre')?.updateValueAndValidity();
      this.miFormulario.get('apellido')?.updateValueAndValidity();
    });
  }

  private contraseñasCoinciden = (control: AbstractControl): ValidationErrors | null => {
    if (!control.value) return null;
    const contraseña = control.parent?.value.contrasenia;
    const contraseniaDos = <string>control.value;
    if (contraseña !== contraseniaDos) return { noCoinciden: true };
    return null;
  };

  // UI helpers
  get f() { return this.miFormulario.controls; }
  mostrarError(ctrl: string, msg: string) {
    return this.f[ctrl].invalid && (this.f[ctrl].dirty || this.f[ctrl].touched) ? msg : '';
  }

  // ===================== Acciones ======================
  async enviarFormulario() {
    if (this.miFormulario.invalid) {
      this.error.set('Formulario inválido, por favor revisá los datos solicitados.');
      this.miFormulario.markAllAsTouched();
      return;
    }

    this.error.set('');
    this.isProcesando.set(true);

    try {
      const email = (this.f['email']?.value || '').toLowerCase();
      const existe = await this.us.traerUsuarioMail(email);

      // Evitar choque por anónimo existente
      if (this.f['rol']?.value != Rol.ClienteAnonimo) {
        if ((existe.data?.length ?? 0) > 0) {
          this.error.set('Mail ingresado no disponible');
          this.isProcesando.set(false);
          return;
        }
      }

      const nombreUsuario = `${(this.f['nombre']?.value || '').toLowerCase()}_${(this.f['apellido']?.value || '').toLowerCase()}`;

      // Subir foto (obligatoria en tu flujo)
      let fotoPublica: string | undefined = undefined;
      if (this.foto) {
        const res = await this.us.db.subirFotoPerfil(this.foto, nombreUsuario);
        if (res instanceof Error) {
          this.error.set(`Error al subir imagen: ${res.message}`);
          return;
        }
        fotoPublica = res!.linkPublico!.data!.publicUrl;
      } else {
        if (!this.googleLoginEnabled()) {
          this.mostrarToast("No se pudo tomar una foto", "danger");
          return;
        }
      }

      this.nuevoUsuario = {
        mail: email || undefined,
        contrasenia: this.googleLoginEnabled() ? undefined : (this.f['contrasenia']?.value || undefined),
        nombre: this.googleLoginEnabled() ? undefined : (this.f['nombre']?.value || '').toLowerCase(),
        apellido: this.googleLoginEnabled() ? undefined : (this.f['apellido']?.value || '').toLowerCase(),
        documento: this.f['documento']?.value || undefined,
        rol: this.f['rol']?.value,
        foto_url: this.googleLoginEnabled() ? undefined : fotoPublica,
        activo: (this.miFormulario.get('rol')?.value === Rol.ClienteRegistrado) ? false : true,
        aprobado: (this.f['rol']?.value === Rol.ClienteRegistrado) ? false : true,
      };

      await this.registrarUsuario(this.nuevoUsuario);

    } catch (e: any) {
      this.error.set(e?.message ?? 'Error inesperado');
    } finally {
      this.isProcesando.set(false);
    }
  }

  resetErrores() {
    // this.miFormulario.reset(); // limpia valores y errores
    // this.miFormulario.markAsPristine(); // deja el form como nuevo
    this.miFormulario.markAsUntouched();
  }

  // ------------------- MODAL CONFIRMACION ----------------------
  abrirModalConfirm() { this.mostrarModalConfirm = true; }
  cerrarModalConfirm(respuesta: boolean) {
    if (respuesta) {
      this.tomarFoto();
    } else {
      this.mostrarToast('La foto de perfil es necesaria', 'info')
    }
    this.mostrarModalConfirm = false;
  }

  private async registrarUsuario(nuevoUsuario: Usuario) {
    // No resetear spinner acá: mantenerlo en true durante todo el flujo (incluye login anónimo)
    this.isProcesando.set(true);

    try {
      // Si es anónimo, generar credenciales random
      if (nuevoUsuario.rol == Rol.ClienteAnonimo) {
        const randomId = Math.floor(Math.random() * 1000000);
        nuevoUsuario.mail = `anon${randomId}@anon.com`;
        nuevoUsuario.contrasenia = `anon${randomId}`;
      }

      const respuesta = await this.auth.crearCuenta(nuevoUsuario.mail!, nuevoUsuario.contrasenia!);

      if (respuesta.error !== null) {
        this.hayError = true;
        switch (respuesta.error.status) {
          case 400: this.error.set('Se requiere una contraseña válida.'); break;
          case 401: this.error.set('Solicitud inválida'); break;
          case 403: this.error.set('Prohibido: No tenés permiso'); break;
          case 422: this.error.set('El usuario ya existe'); break;
          default: this.error.set('🔄 Error desconocido. Error Status: ' + respuesta.error?.status);
        }
        return;
      }

      if (!respuesta.data.user) {
        this.error.set('El usuario ya existe en Supabase.');
        return;
      }

      nuevoUsuario.auth_user_id = respuesta.data.user?.id;

      if (nuevoUsuario.rol === Rol.ClienteRegistrado) {
        nuevoUsuario.aprobado = false;
      }

      // Insert en tabla usuarios
      const { data, error } = await this.us.cargarUsuario(nuevoUsuario);
      if (error) {
        this.error.set(`Error al cargar usuario: ${error.message}`);
        return;
      }
      if (data && data.length > 0) {
        nuevoUsuario.id = data[0]!.id;
      }

      // Si es registrado, avisos + mail
      if (nuevoUsuario.rol === Rol.ClienteRegistrado) {
        try {
          const rolesDestino = ['duenio', 'supervisor'];
          const titulo = 'Cliente Nuevo!';
          const mensaje = `Revisar y aprobar a ${nuevoUsuario.nombre} ${nuevoUsuario.apellido}.`;

          await lastValueFrom(
            this.push.enviarPushPorRolConLink(
              rolesDestino,
              titulo,
              mensaje,
              '/aprobacion-clientes'
            )
          );
        } catch (e) {
          console.warn('[Push] error enviando notificación:', e);
        }

        // Email
        this.enviarMail(nuevoUsuario.mail!, this.emailAsunto, this.emailMensaje);
      }

      // ✅ Reset visual parcial (pero mantenemos spinner si es anónimo para cubrir el login)
      this.miFormulario.reset();
      this.fotoUrl = null;


      // ✅ Si es ANÓNIMO: INICIAR SESIÓN + GUARDAR TOKEN manteniendo el spinner prendido
      if (nuevoUsuario.rol == Rol.ClienteAnonimo) {
        try {
          const ok = await this.auth.iniciarSesion(nuevoUsuario.mail!, nuevoUsuario.contrasenia!);
          if (ok?.data) {
            await this.guardarPushToken(Rol.ClienteAnonimo, nuevoUsuario.id);
          } else {
            this.mostrarToast('No se pudo iniciar sesión automáticamente', 'danger');
          }
        } catch (e) {
          console.error('[Push/Login] ERROR durante login anónimo:', e);
        }
      }

      this.isProcesando.set(false);
      this.mostrarToast("¡Éxito, nuevo usuario creado!", "success");

      setTimeout(() => {
        if (this.auth.usuarioActual) {
          this.router.navigate(['/home']);
        } else {
          this.router.navigate(['/login']);
        }
      }, 2000);

    } catch (err: any) {
      this.error.set(err?.message ?? 'Error inesperado');
    } finally {
      this.isProcesando.set(false);
    }
  }

  // ----------------- GUARDAR PUSH TOKEN (igual que en Login) -----------------
  private async guardarPushToken(rol?: Rol, usuarioId?: number) {
    const rk = rolKey(rol);
    if (!rk || !usuarioId) return;

    // Solo nativo (Android/iOS)
    const isNative =
      typeof (Capacitor as any).isNativePlatform === 'function'
        ? (Capacitor as any).isNativePlatform()
        : Capacitor.getPlatform() !== 'web';
    if (!isNative) return;

    await Preferences.set({ key: 'push_rol', value: rk });
    await Preferences.set({ key: 'push_uid', value: String(usuarioId) });

    const storedToken = (await Preferences.get({ key: 'push_token' })).value;
    if (storedToken) {
      await this.pushSvc.replaceByToken(rk, storedToken, usuarioId);
      console.log('[Push] replaceByToken con token existente OK (Registro)');
      return;
    }

    this.push.ensureListeners();

    if (!this.registrationHooked) {
      PushNotifications.addListener('registration', async ({ value }) => {
        try {
          const rkNow = (await Preferences.get({ key: 'push_rol' })).value ?? '';
          const uidRaw = (await Preferences.get({ key: 'push_uid' })).value ?? '';
          const uidNow = Number(uidRaw);

          await Preferences.set({ key: 'push_token', value });
          await this.pushSvc.replaceByToken(rkNow, value, uidNow);
          console.log('[Push] registration + replaceByToken OK (Registro)', { rkNow, uidNow });
        } catch (e) {
          console.error('[Push] registration handler error (Registro):', e);
        }
      });

      PushNotifications.addListener('registrationError', (err) => {
        console.error('[Push] registrationError (Registro):', err);
      });

      this.registrationHooked = true;
    }

    const perm = await PushNotifications.requestPermissions();
    if (perm.receive !== 'granted') {
      console.warn('[Push] Permiso NO concedido (Registro)');
      return;
    }

    await PushNotifications.register();

    // segunda garantía
    this.push.ensureListeners();
  }

  async tomarFoto() {
    this.isProcesando.set(true);
    try {
      const data = await this.fotoService.tomarFoto();
      if (data) {
        this.foto = data;
        this.fotoUrl = URL.createObjectURL(data);
      } else {
        if (!this.googleLoginEnabled()) {
          this.error.set('No se pudo tomar la foto');
        }
      }
    } catch {
      this.error.set('Error al acceder a la cámara');
    } finally {
      this.isProcesando.set(false);
    }
  }

  probarSpinner() {
    this.isProcesando.set(true);
    setTimeout(() => this.isProcesando.set(false), 1200);
  }

  async usarEscanerDni() {
    this.isProcesando.set(true);
    try {
      const data = await this.dniScanner.escanearDni();
      if (!data) {
        this.error.set('No se detectó un PDF417 válido');
        return;
      }
      this.miFormulario.patchValue({
        documento: data.dni ?? '',
        nombre: data.nombre ?? '',
        apellido: data.apellido ?? ''
      });
    } catch (e: any) {
      this.error.set(e?.message ?? 'Error escaneando DNI');
    } finally {
      this.isProcesando.set(false);
    }
  }

  // ---------------------- TOAST ----------------------
  mostrarToast(mensaje: string, tipo: 'success' | 'danger' | 'info' = 'info') {
    const id = this.nextId++;
    this.toasts.push({ id, mensaje, tipo, duracion: 3000 });
    setTimeout(() => { this.toasts = this.toasts.filter(t => t.id !== id); }, 3000);
  }

  // ---------------------- EMAIL ----------------------
  enviarMail(emailDestinatario: string, emailAsunto: string, emailMensaje: string) {
    this.emailService
      .enviarEmail(
        `${emailDestinatario}`,
        `${emailAsunto}`,
        `
          <div style="font-family: Verdana, Geneva, Tahoma, sans-serif; font-size: 1.1em;">
            <p>Hola <b> ${this.nuevoUsuario?.nombre} ${this.nuevoUsuario?.apellido}</b> 👋</p>
            <p>Usted ha sido dado de alta como usuario registrado del sistema <b style="color: #f48c2b;" >Saosa App</b> </p>
              <p> Actualmente se encuentra en estado de <b> pendiente de aprobación</b>.</p>
              <p> Ante cualquier cambio del estado de su cuenta se le notificará por este medio.</p>
              <p>Saludos,<br/> <b style="color: #f48c2b;">Equipo de Saosa App.</b></p>
              <img src="https://swquydrhgbqepahokscj.supabase.co/storage/v1/object/public/imagenes_app/logo_transparente.png" alt="Logo" width="120" />
          </div>
        `
      )
      .subscribe({
        next: (res) => { console.log('Correo enviado:', res); },
        error: (err) => { console.error('Error al enviar correo:', err); },
      });
  }

  onToggleGoogleLogin() {
    this.googleLoginEnabled.set(!this.googleLoginEnabled());
    this.resetErrores();
    this.toastService.runToast("googleLoginEnabled: " + this.googleLoginEnabled);
  }



}
