import { Component, computed, effect, inject, signal, NgZone, ChangeDetectorRef } from '@angular/core';
import { IonContent, IonButton } from '@ionic/angular/standalone';
import { Router, RouterLink } from '@angular/router';
import { AuthService } from 'src/app/servicios/auth-service';
import { OkModalComponent } from 'src/app/componentes/modales/ok-modal/ok-modal.component';
import { NavbarComponent } from 'src/app/comp-reutilizables/navbar/navbar.component';

type Carta = { valor: number; label: string };

@Component({
  selector: 'app-mayor-menor',
  standalone: true,
  imports: [ IonContent, IonButton, OkModalComponent, NavbarComponent ],
  templateUrl: './mayor-menor.page.html',
  styleUrls: ['./mayor-menor.page.scss']
})
export class MayorMenorPage {
  private router = inject(Router);
  readonly auth = inject(AuthService);
  private zone = inject(NgZone);
  private cdr  = inject(ChangeDetectorRef);

  // ===== Estado =====
  private mazo = signal<Carta[]>([]);
  private idx = signal(0);
  private _revelada = signal(false);
  private _end = signal(false);
  private _score = signal(0);
  private _finalMsg = signal('');

  // Ronda a 5 comparaciones
  private readonly RONDA_TOTAL = 5;
  private intentos = signal(0);

  // UX locks
  private _thinking = signal(false);

  // Modal OK
  private _showOk  = signal(false);
  private _okTitle = signal('');
  private _okMsg   = signal('');
  private _okBtn   = signal('Aceptar');

  // ===== Selectores =====
  actual   = computed<Carta | null>(() => this.mazo()[this.idx()] ?? null);
  proxima  = computed<Carta | null>(() => this.mazo()[this.idx() + 1] ?? null);
  revelada = computed(() => this._revelada());
  end      = computed(() => this._end());
  score    = computed(() => this._score());
  finalMsg = computed(() => this._finalMsg());
  thinking = computed(() => this._thinking());
  finished = computed(() => this._end());

  intentoActual = computed(() => this.intentos());
  total = this.RONDA_TOTAL;

  message = computed(() => {
    if (!this.auth.usuarioActual) return 'Iniciá sesión para jugar';
    if (this.finished()) return `${this.finalMsg()} | Aciertos ${this.score()}/${this.RONDA_TOTAL}`;
    if (this.revelada()) return 'Revelado. Tocá "Siguiente"';
    return `Intento ${this.intentoActual() + 1}/${this.RONDA_TOTAL}: elegí Mayor o Menor`;
  });

  mostrarModalOk = computed(() => this._showOk());
  titulo         = computed(() => this._okTitle());
  mensaje        = computed(() => this._okMsg());
  botonAceptar   = computed(() => this._okBtn());

  constructor() {
    this.reiniciar();
    effect(() => {
      
    });
  }

  
  private crearMazo(): Carta[] {
    const base = Array.from({ length: 10 }, (_, i) => i + 1);
    const barajado = base.map(v => ({ v, r: Math.random() }))
                         .sort((a, b) => a.r - b.r)
                         .map(({ v }) => v);
    return barajado.map(n => ({ valor: n, label: String(n) }));
  }

  jugar(eleccion: 'MAYOR' | 'MENOR') {
    if (this.finished() || this.revelada() || this.thinking()) return;

    const act = this.actual();
    const prox = this.proxima();
    if (!act || !prox) { this.terminar('No hay suficientes cartas.'); return; }

    this._thinking.set(true);

    setTimeout(() => {
      const esMayor = prox.valor > act.valor;
      const acierto = (eleccion === 'MAYOR') ? esMayor : !esMayor;

      this._revelada.set(true);
      this._thinking.set(false);

      if (acierto) {
        this._score.update(s => s + 1);
        this._finalMsg.set('¡Bien! Adivinaste.');
      } else {
        this._finalMsg.set('Fallaste.');
      }

      // Contabilizar intento
      this.intentos.update(n => n + 1);

      // Si llegamos a 5, evaluamos victoria (≥3 aciertos)
      if (this.intentos() >= this.RONDA_TOTAL) {
        const gano = this._score() >= 3;
        this._end.set(true);
        this._finalMsg.set(
          gano
            ? `¡Ganaste! Aciertos ${this._score()}/${this.RONDA_TOTAL}`
            : `Perdiste. Aciertos ${this._score()}/${this.RONDA_TOTAL}`
        );
        this._okTitle.set(gano ? '¡Ronda ganada!' : 'Ronda finalizada');
        this._okMsg.set(this._finalMsg());
        this._showOk.set(true);
      }

      this.zone.run(() => this.cdr.detectChanges());
    }, 180);
  }

  siguiente() {
    if (!this.revelada() || this.finished()) return;
    this.idx.update(i => i + 1);
    this._revelada.set(false);
  }

  reiniciar() {
    this.mazo.set(this.crearMazo());
    this.idx.set(0);
    this._revelada.set(false);
    this._end.set(false);
    this._score.set(0);
    this._finalMsg.set('');
    this._thinking.set(false);
    this._showOk.set(false);
    this.intentos.set(0);
  }

  private terminar(msg: string) {
    this._end.set(true);
    this._finalMsg.set(msg);
  }

  cerrarModalOk() { this._showOk.set(false); }

 
}
