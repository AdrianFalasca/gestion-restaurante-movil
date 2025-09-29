import { Component, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormBuilder, Validators, ReactiveFormsModule } from '@angular/forms';
import {
  IonContent, IonItem, IonLabel, IonTextarea,
  IonButton, IonNote, IonRadioGroup, IonRadio
} from '@ionic/angular/standalone';

import { NavbarComponent } from '../../comp-reutilizables/navbar/navbar.component';
import { SaosaSpinnerComponent } from '../saosa-spinner/saosa-spinner.component';
import { EncuestaService } from 'src/app/servicios/encuestas-service';
import { Router } from '@angular/router';


@Component({
  selector: 'app-encuesta-cliente',
  standalone: true,
  imports: [
    CommonModule, ReactiveFormsModule,
    IonContent, IonItem, IonLabel, IonTextarea,
    IonButton, IonNote, IonRadioGroup, IonRadio,
    NavbarComponent, SaosaSpinnerComponent
  ],
  templateUrl: './encuesta-cliente.page.html',
  styleUrls: ['./encuesta-cliente.page.scss'],
})
export class EncuestaClientePage {

  constructor(private router: Router) {}

  private fb = inject(FormBuilder);
  private encuestaSvc = inject(EncuestaService);

  isEnviando = signal(false);
  msgOk = signal<string | null>(null);
  msgErr = signal<string | null>(null);

  form = this.fb.group({
    satisfaccion: [null as number | null, [Validators.required, Validators.min(1), Validators.max(5)]],
    comentario: ['', [Validators.maxLength(500)]],
  });

  labels: Record<number, string> = {
    1: 'Muy mal',
    2: 'Mal',
    3: 'Normal',
    4: 'Bien',
    5: 'Excelente'
  };

  onRadioChange(ev: CustomEvent) {
    const v = Number((ev as any).detail?.value ?? null);
    this.form.patchValue({ satisfaccion: Number.isFinite(v) ? v : null });
  }

  // Permite seleccionar tocando cualquier parte de la fila
  setSatisfaccion(v: number) {
    this.form.patchValue({ satisfaccion: v });
  }

  async enviar() {
    this.msgOk.set(null);
    this.msgErr.set(null);

    if (this.form.pending) return;
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      this.msgErr.set('Completá la satisfacción (1 a 5).');
      return;
    }

    this.isEnviando.set(true);
    try {
      const { satisfaccion, comentario } = this.form.value;
      await this.encuestaSvc.crearEncuesta(Number(satisfaccion), comentario?.trim() || null);
      this.form.reset({ satisfaccion: null, comentario: '' });
      this.msgOk.set('¡Gracias! Registramos tu encuesta de hoy.');
    } catch (e: any) {
      const m = (e?.message || '').toLowerCase();
      if (m.includes('ya cargaste') || m.includes('23505')) {
        this.msgErr.set('Ya completaste la encuesta de hoy.');
      } else {
        this.msgErr.set(e?.message || 'No se pudo enviar la encuesta.');
      }
    } finally {
      this.isEnviando.set(false);
    }
  }

    volver() {
      this.router.navigateByUrl('/home');
    }

  get f() { return this.form.controls; }
}
