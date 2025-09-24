import { Component, inject, OnInit, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormBuilder, FormGroup, FormsModule, ReactiveFormsModule, Validators } from '@angular/forms';
import { IonContent, IonHeader, IonTitle, IonToolbar, IonInput, IonItem, IonNote, IonButton, IonImg, IonList, IonSelect, IonSelectOption } from '@ionic/angular/standalone';
import { Router } from '@angular/router';
import { Rol } from 'src/app/enums/enums';
import { Usuario } from 'src/app/interfaces/interfaces';
import { AuthService } from 'src/app/servicios/auth-service';
import { UsuarioService } from 'src/app/servicios/usuario-service';
import { FotoService } from 'src/app/servicios/foto-service';
import { NavbarComponent } from "../navbar/navbar.component";
import { DniScannerService } from 'src/app/servicios/dni-scanner.service';
import { addIcons } from 'ionicons';
import { personOutline, homeOutline, settingsOutline } from 'ionicons/icons';

// Registrar los íconos que vas a usar
addIcons({
  'person-outline': personOutline,
  'home-outline': homeOutline,
  'settings-outline': settingsOutline
});

@Component({
  selector: 'app-registro',
  templateUrl: './registro.page.html',
  styleUrls: ['./registro.page.scss'],
  standalone: true,
  imports: [IonList, IonImg, IonButton, IonNote, IonItem, IonContent, IonTitle, IonToolbar, CommonModule, FormsModule,
    IonInput,
    // Angular
    CommonModule, FormsModule, ReactiveFormsModule, NavbarComponent, IonSelect, IonSelectOption],

})
export class RegistroPage implements OnInit {

  miFormulario!: FormGroup;
  // contrasenia: string = "";
  // mail: string = "";
  rol: Rol | null = null;
  mensajeError = '';
  auth = inject(AuthService);
  fotoService = inject(FotoService);
  us = inject(UsuarioService);
  error = signal<string>("");
  hayError: boolean = false;
  nuevoUsuario: Usuario | null = null;
  foto: File | null = null;
  fotoUrl: string | null = null;
  isProcesando = signal(false);
  
  constructor(private fb: FormBuilder, private router: Router, private dniScanner: DniScannerService) {
  }

  ngOnInit() {
    this.miFormulario = this.fb.group({
      // foto: ['', [Validators.required, Validators.minLength(3)]],
      nombre: ['', [Validators.required, Validators.pattern(/^[a-zA-ZáéíóúÁÉÍÓÚñÑ\s]+$/) , Validators.minLength(3)]],
      apellido: ['', [Validators.required, Validators.pattern(/^[a-zA-ZáéíóúÁÉÍÓÚñÑ\s]+$/) , Validators.minLength(3)]],
      documento: ['', [Validators.required, Validators.pattern(/^[0-9]{8}$/) ]], // solo 8 dígitos exactos
      rol: ['', [Validators.required, Validators.minLength(3)]],
      email: ['', [Validators.required, Validators.email]],
      contrasenia: ['', [Validators.required, Validators.minLength(6)]],
    });

    this.error.set("");

    // Escuchar cambios en el select de rol
    this.miFormulario.get('rol')?.valueChanges.subscribe(value => {
      if (value === Rol.ClienteAnonimo) {
        // Si es anónimo, quitamos validaciones de email y contraseña
        this.miFormulario.get('email')?.clearValidators();
        this.miFormulario.get('contrasenia')?.clearValidators();
        this.miFormulario.get('apellido')?.clearValidators();
        this.miFormulario.get('documento')?.clearValidators();
      } else {
        // Si es registrado, volvemos a poner las validaciones
        console.log(value);
        this.miFormulario.get('email')?.setValidators([Validators.required, Validators.email]);
        this.miFormulario.get('contrasenia')?.setValidators([Validators.required, Validators.minLength(6)]);
        this.miFormulario.get('apellido')?.setValidators([Validators.required, Validators.minLength(3)]);
        this.miFormulario.get('documento')?.setValidators([Validators.required, Validators.minLength(8)]);
      }
      this.miFormulario.get('email')?.updateValueAndValidity();
      this.miFormulario.get('contrasenia')?.updateValueAndValidity();
      this.miFormulario.get('apellido')?.updateValueAndValidity();
      this.miFormulario.get('documento')?.updateValueAndValidity();
    });
  }


  async enviarFormulario() {
    if (this.miFormulario.invalid) {
      this.error.set("Formulario inválido, por favor revice los datos solicitados.");
      this.miFormulario.markAllAsTouched();
      return;
    }

    this.error.set("");
    this.isProcesando.set(true);            // 🔹 mostrar spinner

    try {
      const email = this.miFormulario.get("email")?.value;
      const respuesta = await this.us.traerUsuarioMail(email);

      if ((respuesta.data?.length ?? 0) === 0) {
        const nombreUsuario = `${this.miFormulario.get('nombre')?.value}_${this.miFormulario.get('apellido')?.value}`;

        // 🔹 Subir foto SOLO si existe
        let fotoPublica: string | undefined = undefined;
        if (this.foto) {
          const imagenUno = await this.us.db.subirFotoPerfil(this.foto, nombreUsuario);
          if (imagenUno instanceof Error) {
            this.error.set(`Error al subir imagen: ${imagenUno.message}`);
            return; // salgo y oculto spinner en finally
          }
          fotoPublica = imagenUno!.linkPublico!.data!.publicUrl;
        }

        this.nuevoUsuario = {
          mail: this.miFormulario.get('email')?.value.toLowerCase(),
          contrasenia: this.miFormulario.get('contrasenia')?.value,
          nombre: this.miFormulario.get('nombre')?.value.toLowerCase(),
          apellido: this.miFormulario.get('apellido')?.value.toLowerCase(),
          documento: this.miFormulario.get('documento')?.value,
          rol: this.miFormulario.get('rol')?.value,
          foto_url: fotoPublica,
          activo: (this.miFormulario.get('rol')?.value === Rol.ClienteRegistrado) ? false : true,
          aprobado: (this.miFormulario.get('rol')?.value === Rol.ClienteRegistrado) ? false : true,
        };

        if (this.miFormulario.get("rol")?.value === Rol.ClienteAnonimo) {
          console.log("es cliente Anonimo!!");
          await this.registrarUsuarioAnonimo(this.nuevoUsuario);
        } else {
          await this.registrarUsuario(this.nuevoUsuario);
        }

      } else {
        this.error.set("Email ingresado no disponible");
      }
    } catch (e: any) {
      this.error.set(e?.message ?? "Error inesperado");
    } finally {
      // (opcional) dejarlo visible un toque para que se note:
      // await new Promise(r => setTimeout(r, 800));
      this.isProcesando.set(false);        // 🔹 ocultar spinner
    }
  }


  private async registrarUsuario(nuevoUsuario: Usuario) {
    // 🔹 El spinner ya está activo desde enviarFormulario()
    console.log("usuario a registrar: ", nuevoUsuario);
    const respuesta = await this.auth.crearCuenta(nuevoUsuario.mail!, nuevoUsuario.contrasenia!);

    if (respuesta.error === null) {
      if (!respuesta.data.user) {
        this.error.set('El usuario ya existe en Supabase.');
        return;
      }

      nuevoUsuario.auth_user_id = respuesta.data.user?.id;
      if (nuevoUsuario.rol! === Rol.ClienteRegistrado) {
        console.log("es cliente registrado! 1");
        nuevoUsuario.aprobado = false;
      }

      const { data, error } = await this.us.cargarUsuario(nuevoUsuario);
      if (error) {
        this.error.set(`Error al cargar usuario: ${error.message}`);
        return;
      }
      if (data && data.length > 0) {
        nuevoUsuario.id = data[0]!.id;
      }

      this.miFormulario.reset();
      this.router.navigate(['/home']);
    } else {
      this.hayError = true;
      switch (respuesta.error.status) {
        case 400: this.error.set("Se requiere una contraseña válida."); break;
        case 401: this.error.set("Solicitud inválida"); break;
        case 403: this.error.set("Prohibido: No tenés permiso"); break;
        case 422: this.error.set("El usuario ya existe"); break;
        default: this.error.set("🔄 Error desconocido. Error Status: " + respuesta.error?.status);
      }
    }
  }

  private async registrarUsuarioAnonimo(nuevoUsuarioAnonimo: Usuario) {
    // 🔹 El spinner ya está activo desde enviarFormulario()
    console.log("usuario anonimo a registrar: ", nuevoUsuarioAnonimo);
    const respuesta = await this.auth.iniciarSesionAnonimo(nuevoUsuarioAnonimo.nombre!);

    if (respuesta.error === null) {
      if (!respuesta.data.user) {
        this.error.set('El usuario ya existe en Supabase.');
        return;
      }

      nuevoUsuarioAnonimo.auth_user_id = respuesta.data.user?.id;
      if (nuevoUsuarioAnonimo.rol! === Rol.ClienteAnonimo) {
        console.log("es cliente anonimo!");
        nuevoUsuarioAnonimo.aprobado = true;
      }

      const { data, error } = await this.us.cargarUsuario(nuevoUsuarioAnonimo);
      if (error) {
        this.error.set(`Error al cargar usuario: ${error.message}`);
        return;
      }
      if (data && data.length > 0) {
        nuevoUsuarioAnonimo.id = data[0]!.id;
      }

      this.miFormulario.reset();
      this.router.navigate(['/login']);
    } else {
      this.hayError = true;
      switch (respuesta.error.status) {
        case 400: this.error.set("Se requiere una contraseña válida."); break;
        case 401: this.error.set("Solicitud inválida"); break;
        case 403: this.error.set("Prohibido: No tenés permiso"); break;
        case 422: this.error.set("El usuario ya existe"); break;
        default: this.error.set("🔄 Error desconocido. Error Status: " + respuesta.error?.status);
      }
    }
  }


  async tomarFoto() {
    this.isProcesando.set(true);          // 🔹 mostrar spinner
    try {
      const data = await this.fotoService.tomarFoto();
      if (data) {
        this.foto = data;
        this.fotoUrl = URL.createObjectURL(data);
      } else {
        this.error.set("No se pudo tomar la foto");
      }
    } catch {
      this.error.set("Error al acceder a la cámara");
    } finally {
      this.isProcesando.set(false);       // 🔹 ocultar spinner
    }
  }


  probarSpinner() {
    this.isProcesando.set(true);
    setTimeout(() => this.isProcesando.set(false), 1500);
  }


  async usarEscanerDni() {
    this.isProcesando.set(true);
    try {
      const data = await this.dniScanner.escanearDni();
      if (!data) {
        this.error.set('No se detectó un PDF417 válido');
        return;
      }
      //para ver los datos de retorno de la lectura de QR DNI:
      // this.error.set(`DNI data: ${data.nombre} ${data.apellido} ${data.raw}`);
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
}
