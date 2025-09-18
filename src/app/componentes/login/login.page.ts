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

@Component({
  selector: 'app-login',
  templateUrl: './login.page.html',
  styleUrls: ['./login.page.scss'],
  standalone: true,
  imports: [
    // Ionic
    IonContent, IonToolbar, IonTitle, IonItem, IonLabel, IonNote,
    IonButton, IonInput, IonText, IonIcon, IonGrid, IonRow, IonCol,
    // Angular
    CommonModule, FormsModule, ReactiveFormsModule,
    // Componentes propios
    NavbarComponent,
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

  constructor(private fb: FormBuilder, private router: Router) {}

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

    // Si no quedó error, reseteo el form
    if (!this.errorSignal()) {
      this.miFormulario.reset();
    }
  }

  async loguearse(mail: string, contrasenia: string) {
    this.isLoading.set(true);

    try {
      // (Opcional) delay para testear el spinner
      // await new Promise(r => setTimeout(r, 1500));

      const retorno = await this.usuario.traerUsuarioMail(mail);
      
      if (retorno.error == null && retorno.data.length > 0) {
        const usuarioEntrante = retorno.data[0] as Usuario;
        console.log('----usuario: ', retorno);

        if (usuarioEntrante.rol === Rol.ClienteRegistrado) {
          console.log("usuario: ", usuarioEntrante);
          console.log("usuario aprobado: ", usuarioEntrante.aprobado);
          if (usuarioEntrante.aprobado) {
            const { data, error } = await this.auth.iniciarSesion(mail, contrasenia);
            console.log('data ', data, 'error ', error);

            if (data) {
              this.errorSignal.set(null);
              this.router.navigate(['home']);
              console.log('Bienvenido ...');
            } else {
              this.errorSignal.set(error ?? 'Error desconocido de autenticación');
            }
          } else {
            this.errorSignal.set('Necesita pedir aprobación para poder ingresar.');
          }
        } else {
          const { data, error } = await this.auth.iniciarSesion(mail, contrasenia);
          console.log('data ', data, 'error ', error);

          if (data) {
            this.errorSignal.set(null);
            this.router.navigate(['home']);
          } else if (error) {
            this.errorSignal.set(error);
          } else {
            this.errorSignal.set('Error desconocido de autenticación');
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
        } else {
          this.errorSignal.set('No se encontró el usuario');
        }
      }
    } finally {
      this.isLoading.set(false);
    }
  }

  // Acceso rápido
  async ingresarRapido(a: AccesoRapido) {
    if (this.isLoading()) return;

    this.isLoading.set(true);
    try {
      const { error } = await this.auth.loginRapido(a);
      if (!error) {
        this.errorSignal.set(null);
        this.router.navigate(['home']);
      } else {
        this.errorSignal.set(error);
      }
    } catch (e: any) {
      this.errorSignal.set(e?.message ?? 'Error inesperado');
    } finally {
      this.isLoading.set(false);
    }
  }
}
