import { Component, inject, OnInit, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormBuilder, FormGroup, FormsModule, ReactiveFormsModule, Validators } from '@angular/forms';
import {
  IonContent, IonHeader, IonTitle, IonToolbar,
  IonItem, IonLabel, IonNote, IonButton, IonInput, IonText, IonIcon } from '@ionic/angular/standalone';

import { Router } from '@angular/router';
import { AuthService } from 'src/app/servicios/auth-service';
import { UsuarioService } from 'src/app/servicios/usuario-service';
import { Usuario } from 'src/app/interfaces/interfaces';
import { Rol } from "src/app/enums/enums";
import Swal from 'sweetalert2';
import { NavbarComponent } from "../navbar/navbar.component";

import { AccesoRapido } from 'src/app/config/accesos-rapidos';
import { IonGrid, IonRow, IonCol } from '@ionic/angular/standalone';


@Component({
  selector: 'app-login',
  templateUrl: './login.page.html',
  styleUrls: ['./login.page.scss'],
  standalone: true,
  imports: [IonText, 
    // Ionic
    IonButton, IonNote, IonLabel, IonItem, IonContent, IonHeader, IonTitle, IonToolbar,
    IonInput,IonGrid, IonRow, IonCol, IonText, IonIcon,
    // Angular
    CommonModule, FormsModule, ReactiveFormsModule,
    NavbarComponent
    
]
})
export class LoginPage implements OnInit {
  miFormulario!: FormGroup;
  // contrasenia: string = "";
  // mail: string = "";
  mensajeError = '';
  auth = inject(AuthService);
  usuario = inject(UsuarioService);
  errorSignal = signal<string>("");
  //Acceso rápido
  accesosRapidos = signal<AccesoRapido[]>([]);

 

  constructor(private fb: FormBuilder, private router: Router) { }

  ngOnInit() {
    this.miFormulario = this.fb.group({
      // nombre: ['', [Validators.required, Validators.minLength(3)]],
      email: ['', [Validators.required, Validators.email]],
      contrasenia: ['', [Validators.required, Validators.minLength(6)]],
    });
      //Acceso rápido
    this.accesosRapidos.set(this.auth.getAccesosRapidos());
  
  }

  enviarFormulario() {
    if (this.miFormulario.valid) {
      console.log('Formulario válido:', this.miFormulario.value);
      console.log("mail: ", this.miFormulario.get('email')?.value);
      console.log("contrasenia: ", this.miFormulario.get('contrasenia')?.value);
      this.loguearse(this.miFormulario.get('email')?.value, this.miFormulario.get('contrasenia')?.value);
      this.miFormulario.reset();
    } else {
      console.log('Formulario inválido');
      this.miFormulario.markAllAsTouched();
    }
  }


  // rellenar(array: string[]) {
  //   this.mail = array[0];
  //   this.contrasenia = array[1];
  // }

  async loguearse(mail: string, contrasenia: string) {
    let retorno = await this.usuario.traerUsuarioMail(mail);
    console.log("usuario: ", retorno);
    if (retorno.error == null && retorno.data.length > 0) {
      const usuarioEntrante = retorno.data[0] as Usuario;
      if (usuarioEntrante.rol == Rol.ClienteRegistrado) {
        if (usuarioEntrante.aprobado) {
          const { data, error } = await this.auth.iniciarSesion(mail, contrasenia);
          console.log("data ", data, "error ", error);
          if (data) {
            this.router.navigate(["home"]);
            console.log("Bienvenido ...");
          } else {
            this.errorSignal.set(error);
          }
        } else {
          this.errorSignal.set("Usuario no autorizado");
        }
      } else {
        const { data, error } = await this.auth.iniciarSesion(mail, contrasenia);
        console.log("data ", data, "error ", error);
        if (data) {
          this.router.navigate(["home"]);
        }
        if (error)
        {
          this.errorSignal.set(error);
        }
      }
    } else {
      if (retorno.error) {
        let nuevoError = "";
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
        console.log("error", retorno.error);
            this.errorSignal.set(nuevoError);
      }
    }
  }

  //Acceso rápido
async ingresarRapido(a: AccesoRapido) {
  try {
    const { error } = await this.auth.loginRapido(a); 
    if (!error) {
      this.router.navigate(['home']);
    } else {
      this.errorSignal?.set?.(error); 
    }
  } catch (e: any) {
    this.errorSignal?.set?.(e?.message ?? 'Error inesperado');
  }
}

}
