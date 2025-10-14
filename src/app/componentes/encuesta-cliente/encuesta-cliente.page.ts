import { Component, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormBuilder, Validators, ReactiveFormsModule } from '@angular/forms';
import {
  IonContent, IonItem, IonLabel, IonTextarea,
  IonButton, IonNote, IonRange
} from '@ionic/angular/standalone';

import { NavbarComponent } from '../../comp-reutilizables/navbar/navbar.component';
import { SaosaSpinnerComponent } from '../saosa-spinner/saosa-spinner.component';
import { EncuestaService } from 'src/app/servicios/encuestas-service';
import { Router } from '@angular/router';

type CampoLikert =
  | 'calidad_comida'
  | 'limpieza_establecimiento'
  | 'rapidez_atencion'
  | 'rapidez_entrega'
  | 'amabilidad_personal'
  | 'precio_calidad'
  | 'probabilidad_recomendar';

type CampoTipo = 'radio' | 'slider';

type Campo = {
  key: CampoLikert | 'satisfaccion';
  label: string;
  requerido: boolean;
  tipo: CampoTipo;
  hint?: string;
};

@Component({
  selector: 'app-encuesta-cliente',
  standalone: true,
  imports: [
    CommonModule, ReactiveFormsModule,
    IonContent, IonItem, IonLabel, IonTextarea,
    IonButton, IonNote, IonRange,
    NavbarComponent, SaosaSpinnerComponent
  ],
  templateUrl: './encuesta-cliente.page.html',
  styleUrls: ['./encuesta-cliente.page.scss'],
})
export class EncuestaClientePage {
  private fb = inject(FormBuilder);
  private encuestaSvc = inject(EncuestaService);
  constructor(private router: Router) {}

  isEnviando = signal(false);
  msgOk = signal<string | null>(null);
  msgErr = signal<string | null>(null);

  // ⬇️ Solo Likert/satisfacción en la matriz (comentario queda aparte como antes)
  campos: Campo[] = [
    { key: 'satisfaccion',             label: 'Satisfacción general',         requerido: false, tipo: 'slider', hint: '1 = Muy baja, 5 = Muy alta' },
    { key: 'calidad_comida',           label: 'Calidad de la comida',         requerido: true,  tipo: 'radio'  },
    { key: 'limpieza_establecimiento', label: 'Limpieza del establecimiento', requerido: true,  tipo: 'radio'  },
    { key: 'rapidez_atencion',         label: 'Rapidez en atender',           requerido: true,  tipo: 'radio'  },
    { key: 'rapidez_entrega',          label: 'Rapidez en entregar',          requerido: true,  tipo: 'slider' },
    { key: 'amabilidad_personal',      label: 'Amabilidad del personal',      requerido: true,  tipo: 'radio'  },
    { key: 'precio_calidad',           label: 'Relación precio–calidad',      requerido: true,  tipo: 'radio'  },
    { key: 'probabilidad_recomendar',  label: '¿Volverías/Recomendarías?',    requerido: true,  tipo: 'radio'  },
  ];

  form = this.fb.group({
    // opcional (DB permite NULL)
    satisfaccion: [null as number | null, [Validators.min(1), Validators.max(5)]],

    // obligatorios (NOT NULL, 1..5)
    calidad_comida:           [null as number | null, [Validators.required, Validators.min(1), Validators.max(5)]],
    limpieza_establecimiento: [null as number | null, [Validators.required, Validators.min(1), Validators.max(5)]],
    rapidez_atencion:         [null as number | null, [Validators.required, Validators.min(1), Validators.max(5)]],
    rapidez_entrega:          [null as number | null, [Validators.required, Validators.min(1), Validators.max(5)]],
    amabilidad_personal:      [null as number | null, [Validators.required, Validators.min(1), Validators.max(5)]],
    precio_calidad:           [null as number | null, [Validators.required, Validators.min(1), Validators.max(5)]],
    probabilidad_recomendar:  [null as number | null, [Validators.required, Validators.min(1), Validators.max(5)]],

    // comentario (OPCIONAL) — queda igual que antes
    comentario: ['',[Validators.maxLength(500)]],
  });

  // helpers UI
  val(k: Campo['key']) { return this.form.get(k)?.value as number | null; }
  isSel(k: Campo['key'], n: number) { return this.val(k) === n; }
  setVal(k: Campo['key'], n: number) { this.form.patchValue({ [k]: n }); }
  clearVal(k: Campo['key']) { this.form.patchValue({ [k]: null }); }

  async enviar() {
    this.msgOk.set(null);
    this.msgErr.set(null);

    if (this.form.pending) return;
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      this.msgErr.set('Completá los campos obligatorios con un valor entre 1 y 5.');
      return;
    }

    this.isEnviando.set(true);
    try {
      const v = this.form.value;

      await this.encuestaSvc.crearEncuesta({
        // 7 obligatorios
        calidad_comida:           Number(v.calidad_comida),
        limpieza_establecimiento: Number(v.limpieza_establecimiento),
        rapidez_atencion:         Number(v.rapidez_atencion),
        rapidez_entrega:          Number(v.rapidez_entrega),
        amabilidad_personal:      Number(v.amabilidad_personal),
        precio_calidad:           Number(v.precio_calidad),
        probabilidad_recomendar:  Number(v.probabilidad_recomendar),
        // opcionales
        satisfaccion: v.satisfaccion == null ? null : Number(v.satisfaccion),
        comentario: (v.comentario ?? '').toString().trim() || null,
      });

      this.form.reset({
        satisfaccion: null,
        calidad_comida: null,
        limpieza_establecimiento: null,
        rapidez_atencion: null,
        rapidez_entrega: null,
        amabilidad_personal: null,
        precio_calidad: null,
        probabilidad_recomendar: null,
        comentario: ''
      });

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
  
  trackByKey(index: number, item: Campo) {
    return item.key;
  }

  volver() { this.router.navigateByUrl('/home'); }

  get f() { return this.form.controls; }
}
