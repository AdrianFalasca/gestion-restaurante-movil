import { Component, inject, OnInit, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormBuilder, FormGroup, FormsModule, ReactiveFormsModule, Validators } from '@angular/forms';
import { IonContent, IonHeader, IonTitle, IonToolbar, IonInput, IonItem, IonLabel, IonNote, IonButton, IonImg } from '@ionic/angular/standalone';
import { Router } from '@angular/router';
import { Rol } from 'src/app/enums/enums';
import { Usuario } from 'src/app/interfaces/interfaces';
import { AuthService } from 'src/app/servicios/auth-service';
import { UsuarioService } from 'src/app/servicios/usuario-service';
import { FotoService } from 'src/app/servicios/foto-service';
import { NavbarComponent } from "../navbar/navbar.component";

@Component({
  selector: 'app-registro',
  templateUrl: './registro.page.html',
  styleUrls: ['./registro.page.scss'],
  standalone: true,
  imports: [IonImg, IonButton, IonNote, IonLabel, IonItem, IonContent, IonHeader, IonTitle, IonToolbar, CommonModule, FormsModule,
    IonInput,
    // Angular
    CommonModule, FormsModule, ReactiveFormsModule, NavbarComponent]
})
export class RegistroPage implements OnInit {
  miFormulario!: FormGroup;
  // contrasenia: string = "";
  // mail: string = "";
  mensajeError = '';
  auth = inject(AuthService);
  fotoService = inject(FotoService);
  us = inject(UsuarioService);
  error = signal<string>("");
  hayError: boolean = false;
  nuevoUsuario: Usuario | null = null;
  foto: File | null = null;
  fotoUrl: string | null = null;

  constructor(private fb: FormBuilder, private router: Router) { }

  ngOnInit() {
    this.miFormulario = this.fb.group({
      nombre: ['', [Validators.required, Validators.minLength(3)]],
      apellido: ['', [Validators.required, Validators.minLength(3)]],
      documento: ['', [Validators.required, Validators.minLength(8)]],
      rol: ['', [Validators.required, Validators.minLength(3)]],
      email: ['', [Validators.required, Validators.email]],
      contrasenia: ['', [Validators.required, Validators.minLength(6)]],
    });
  }

  enviarFormulario() {
    if (this.miFormulario.valid) {

      this.us.traerUsuarioMail(this.miFormulario.get("email")?.value).then((respuesta) => {

        //Verifico que el mail no existe en la tabla usuarios, si es asi creo una nueva cuenta
        if (respuesta.data?.length! == 0) {
          let nombreUsuario = this.miFormulario.get('nombre')?.value + "_" + this.miFormulario.get('apellido')?.value
          this.us.db.subirFotoPerfil(this.foto!, nombreUsuario).then((imagenUno) => {
            if (imagenUno instanceof Error) {
              this.error.set(`Error al subir imagen: ${imagenUno.message}`);
            } else {
              this.nuevoUsuario = {
                mail: this.miFormulario.get('email')?.value.toLowerCase(),
                contrasenia: this.miFormulario.get('contrasenia')?.value,
                nombre: this.miFormulario.get('nombre')?.value.toLowerCase(),
                apellido: this.miFormulario.get('apellido')?.value.toLowerCase(),
                documento: this.miFormulario.get('documento')?.value,
                rol: this.miFormulario.get('rol')?.value,
                foto_url: imagenUno!.linkPublico!.data!.publicUrl,
                activo: true,
              };
              this.registrarse(this.nuevoUsuario);
            }

          });
        } else {
          //el mail ya existe en la BBDD
          this.error.set("Email ingresado no disponible");
        }
      })
    } else {
      this.error.set("Formulario inválido, por favor revice los datos solicitados.");
      this.miFormulario.markAllAsTouched();
    }
  }

  async registrarse(nuevoUsuario: Usuario) {
    const respuesta = await this.auth.crearCuenta(nuevoUsuario.mail!, nuevoUsuario.contrasenia!);
    console.log("registrO::", respuesta);

    if (respuesta.error === null) {
      if (!respuesta.data.user) {
        console.log('El usuario ya existe en Supabase.');
      } else {
        console.log("---respuesta.data.user?.id : ", respuesta.data.user?.id);
        nuevoUsuario.auth_user_id = respuesta.data.user?.id;
        if (nuevoUsuario.rol! === Rol.ClienteRegistrado) {
          nuevoUsuario.aprobado = false;
        }
        await this.us.cargarUsuario(nuevoUsuario).then(({ data, error }) => {
          if (error == null) {
            if (data && data.length > 0) {
              nuevoUsuario.id = data[0]!.id;
              console.log("nuevoUsuario :", nuevoUsuario);
              console.log("rol :", nuevoUsuario.rol!);
            }
          } else {
            console.log("---ERROR carga usuariO:", error.message);
          }
        });

        this.miFormulario.reset();
        this.router.navigate(['/login']);
        // Swal.fire("Cuenta creada. Por favor, confirme su mail para poder activar su cuenta.", 'success').then((respuesta) => {
        //   console.log("Respuesta ", respuesta);
        //   if (respuesta.isConfirmed)
        // });
      }
    } else {
      this.hayError = true;
      console.log("*** error: ", respuesta.error.message);
      switch (respuesta.error.status) {
        case 400:
          this.error.set("Se requiere una contraseña válida.");
          break;
        case 401:
          this.error.set("Solicitud inválida");
          break;
        case 403:
          this.error.set("Prohibido: No tenés permiso");
          break;
        case 422:
          this.error.set("El usuario ya existe");
          break;
        default:
          this.error.set("🔄 Error desconocido. Error Status: " + respuesta.error?.status);
      }
    }
  }

  async tomarFoto() {
    const data = await this.fotoService.tomarFoto();
    if (data) {
      this.foto = data;
      this.fotoUrl = URL.createObjectURL(data);
      console.log("foto tomada!");
    } else {
      console.log("Error foto");
    }
  }
}
