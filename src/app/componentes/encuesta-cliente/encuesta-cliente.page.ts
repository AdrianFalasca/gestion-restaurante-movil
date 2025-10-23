import { Component, inject, OnInit, signal } from '@angular/core';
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
import { OkModalComponent } from 'src/app/componentes/modales/ok-modal/ok-modal.component';
import { IonicModule } from '@ionic/angular';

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
    NavbarComponent, SaosaSpinnerComponent, OkModalComponent, IonicModule
  ],
  templateUrl: './encuesta-cliente.page.html',
  styleUrls: ['./encuesta-cliente.page.scss'],
})
export class EncuestaClientePage implements OnInit {
  private fb = inject(FormBuilder);
  private encuestaSvc = inject(EncuestaService);
  encuestaHabilitadaEstadia = signal<boolean>(false);

  isProcesando = signal(false); //spinner

  constructor(private router: Router) { }



  // estados
  isEnviando = signal(false);
  msgOk = signal<string | null>(null);
  msgErr = signal<string | null>(null);

  // modal
  mostrarModal = signal(false);
  modalTitulo = signal<string>('');
  modalMensaje = signal<string>('');

  // matriz de campos
  campos: Campo[] = [
    { key: 'satisfaccion', label: 'Satisfacción general', requerido: false, tipo: 'slider', hint: '1 = Muy baja, 5 = Muy alta' },
    { key: 'calidad_comida', label: 'Calidad de la comida', requerido: true, tipo: 'radio' },
    { key: 'limpieza_establecimiento', label: 'Limpieza del establecimiento', requerido: true, tipo: 'radio' },
    { key: 'rapidez_atencion', label: 'Rapidez en atender', requerido: true, tipo: 'radio' },
    { key: 'rapidez_entrega', label: 'Rapidez en entregar', requerido: true, tipo: 'slider' },
    { key: 'amabilidad_personal', label: 'Amabilidad del personal', requerido: true, tipo: 'radio' },
    { key: 'precio_calidad', label: 'Relación precio–calidad', requerido: true, tipo: 'radio' },
    { key: 'probabilidad_recomendar', label: '¿Volverías/Recomendarías?', requerido: true, tipo: 'radio' },
  ];

  form = this.fb.group({
    satisfaccion: [null as number | null, [Validators.min(1), Validators.max(5)]],
    calidad_comida: [null as number | null, [Validators.required, Validators.min(1), Validators.max(5)]],
    limpieza_establecimiento: [null as number | null, [Validators.required, Validators.min(1), Validators.max(5)]],
    rapidez_atencion: [null as number | null, [Validators.required, Validators.min(1), Validators.max(5)]],
    rapidez_entrega: [null as number | null, [Validators.required, Validators.min(1), Validators.max(5)]],
    amabilidad_personal: [null as number | null, [Validators.required, Validators.min(1), Validators.max(5)]],
    precio_calidad: [null as number | null, [Validators.required, Validators.min(1), Validators.max(5)]],
    probabilidad_recomendar: [null as number | null, [Validators.required, Validators.min(1), Validators.max(5)]],
    comentario: ['', [Validators.maxLength(500)]],
  });

  // helpers UI
  val(k: Campo['key']) { return this.form.get(k)?.value as number | null; }
  isSel(k: Campo['key'], n: number) { return this.val(k) === n; }
  setVal(k: Campo['key'], n: number) { this.form.patchValue({ [k]: n }); }
  clearVal(k: Campo['key']) { this.form.patchValue({ [k]: null }); }

  ngOnInit() {
    this.isProcesando.set(true);
    this.consultarDisponibilidadEncuesta();
  }

  async consultarDisponibilidadEncuesta() {
    this.encuestaHabilitadaEstadia.set(!(await this.encuestaSvc.traerUsuarioHabilitadoEncuesta()));
    this.isProcesando.set(false);
  }

  async enviar() {
    this.msgOk.set(null);
    this.msgErr.set(null);

    if (this.form.pending) return;
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      this.msgErr.set('Completá los campos obligatorios con un valor entre 1 y 5.');
      // también podés abrir modal de validación si querés
      return;
    }

    this.isEnviando.set(true);
    try {
      const v = this.form.value;

      await this.encuestaSvc.crearEncuesta({
        calidad_comida: Number(v.calidad_comida),
        limpieza_establecimiento: Number(v.limpieza_establecimiento),
        rapidez_atencion: Number(v.rapidez_atencion),
        rapidez_entrega: Number(v.rapidez_entrega),
        amabilidad_personal: Number(v.amabilidad_personal),
        precio_calidad: Number(v.precio_calidad),
        probabilidad_recomendar: Number(v.probabilidad_recomendar),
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

      // banner + modal de éxito
      this.msgOk.set('¡Gracias! Registramos tu encuesta de hoy.');
      this.modalTitulo.set('¡Encuesta enviada!');
      this.modalMensaje.set('Gracias por compartir tu opinión. Ya registramos tu encuesta de hoy ✅.');
      this.mostrarModal.set(true);

    } catch (e: any) {
      const m = (e?.message || '').toLowerCase();
      if (m.includes('ya cargaste') || m.includes('23505')) {
        this.msgErr.set('Ya completaste la encuesta de hoy.');
      } else {
        this.msgErr.set(e?.message || 'No se pudo enviar la encuesta.');
      }

      // modal también en error (pediste “mostrar todo”)
      this.modalTitulo.set('Ups…');
      this.modalMensaje.set(this.msgErr() ?? 'No se pudo enviar la encuesta.');
      this.mostrarModal.set(true);

    } finally {
      this.isEnviando.set(false);
      setTimeout(() => {
        this.consultarDisponibilidadEncuesta();
      }, 3000);
  }
}

onCerrarModal() {
  this.mostrarModal.set(false);
  // Si querés volver al cerrar el modal:
  // this.volver();
}

trackByKey(index: number, item: Campo) {
  return item.key;
}

volver() { this.router.navigateByUrl('/home'); }

  get f() { return this.form.controls; }
}
