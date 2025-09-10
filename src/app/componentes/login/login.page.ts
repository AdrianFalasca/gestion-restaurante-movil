import { Component, OnInit } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormBuilder, FormGroup, FormsModule, ReactiveFormsModule, Validators } from '@angular/forms';
import {
  IonContent, IonHeader, IonTitle, IonToolbar,
  IonItem, IonLabel, IonNote, IonButton, IonInput
} from '@ionic/angular/standalone';

@Component({
  selector: 'app-login',
  templateUrl: './login.page.html',
  styleUrls: ['./login.page.scss'],
  standalone: true,
  imports: [
    // Ionic
    IonButton, IonNote, IonLabel, IonItem, IonContent, IonHeader, IonTitle, IonToolbar,
    IonInput,              // NECESARIO para evitar NG01203
    // Angular
    CommonModule, FormsModule, ReactiveFormsModule,
  ]
})
export class LoginPage implements OnInit {
  miFormulario!: FormGroup;
  email = '';
  contrasenia = '';
  mensajeError = '';

  constructor(private fb: FormBuilder) {}

  ngOnInit() {
    this.miFormulario = this.fb.group({
      nombre: ['', [Validators.required, Validators.minLength(3)]],
      email: ['', [Validators.required, Validators.email]],
      password: ['', [Validators.required, Validators.minLength(6)]],
    });
  }

  enviarFormulario() {
    if (this.miFormulario.valid) {
      console.log('Formulario válido:', this.miFormulario.value);
    } else {
      console.log('Formulario inválido');
      this.miFormulario.markAllAsTouched();
    }
  }
}
