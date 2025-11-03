import { Component, computed, effect, inject, signal, NgZone, ChangeDetectorRef, OnInit, isDevMode } from '@angular/core';
import { IonContent, IonButton } from '@ionic/angular/standalone';
import { Router } from '@angular/router';
import { AuthService } from 'src/app/servicios/auth-service';
import { OkModalComponent } from 'src/app/componentes/modales/ok-modal/ok-modal.component';
import { NavbarComponent } from 'src/app/comp-reutilizables/navbar/navbar.component';

// Servicios de pedido y juegos
import { PedidosService } from 'src/app/servicios/pedidos.service';
import { JuegosService } from 'src/app/servicios/juegos.service';
import { UsuarioService } from 'src/app/servicios/usuario-service'; // 👈 NUEVO

type Carta = { valor: number; label: string };

// % de descuento para este juego
const DESCUENTO_PCT = 20;

@Component({
  selector: 'app-mayor-menor',
  standalone: true,
  imports: [IonContent, IonButton, OkModalComponent, NavbarComponent],
  templateUrl: './mayor-menor.page.html',
  styleUrls: ['./mayor-menor.page.scss'],
})
export class MayorMenorPage implements OnInit {
  private router = inject(Router);
  readonly auth = inject(AuthService);
  private zone = inject(NgZone);
  private cdr = inject(ChangeDetectorRef);

  private pedidos = inject(PedidosService);
  private juegos = inject(JuegosService);
  private usuarios = inject(UsuarioService); // 👈 NUEVO

  private pedidoId!: number | null;
  private partidasJugadas = signal(0); // cuenta RONDAS (no comparaciones)
  private descuentoAplicado = signal(false);

  // NUEVO: elegibilidad (registrado = true / anónimo = false)
  private puedePremio = signal(false); // 👈 NUEVO

  // ===== Estado del juego =====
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
  private _showOk = signal(false);
  private _okTitle = signal('');
  private _okMsg = signal('');
  private _okBtn = signal('Aceptar');

  // ===== Selectores =====
  actual = computed<Carta | null>(() => this.mazo()[this.idx()] ?? null);
  proxima = computed<Carta | null>(() => this.mazo()[this.idx() + 1] ?? null);
  revelada = computed(() => this._revelada());
  end = computed(() => this._end());
  score = computed(() => this._score());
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
  titulo = computed(() => this._okTitle());
  mensaje = computed(() => this._okMsg());
  botonAceptar = computed(() => this._okBtn());

  readonly dev = isDevMode();

  constructor() {
    this.reiniciar();
    effect(() => {
      // no-op
    });
  }

  async ngOnInit(): Promise<void> {
    // tomar pedido actual para poder registrar primer intento
    this.pedidoId = this.pedidos.pedidoActualId();

    // 👇 NUEVO: determinar elegibilidad de descuento
    try {
      const esReg = await this.usuarios.esClienteRegistrado();
      this.puedePremio.set(esReg);
    } catch {
      this.puedePremio.set(false);
    }
  }

  // ===== Lógica de juego =====
  private crearMazo(): Carta[] {
    const base = Array.from({ length: 10 }, (_, i) => i + 1);
    const barajado = base
      .map((v) => ({ v, r: Math.random() }))
      .sort((a, b) => a.r - b.r)
      .map(({ v }) => v);
    return barajado.map((n) => ({ valor: n, label: String(n) }));
  }

  jugar(eleccion: 'MAYOR' | 'MENOR') {
    if (this.finished() || this.revelada() || this.thinking()) return;

    const act = this.actual();
    const prox = this.proxima();
    if (!act || !prox) {
      this.terminar('No hay suficientes cartas.');
      return;
    }

    this._thinking.set(true);

    setTimeout(async () => {
      const esMayor = prox.valor > act.valor;
      const acierto = eleccion === 'MAYOR' ? esMayor : !esMayor;

      this._revelada.set(true);
      this._thinking.set(false);

      if (acierto) {
        this._score.update((s) => s + 1);
        this._finalMsg.set('¡Bien! Adivinaste.');
      } else {
        this._finalMsg.set('Fallaste.');
      }

      // Contabilizar intento de la RONDA
      this.intentos.update((n) => n + 1);

      // Fin de ronda (5 comparaciones)
      if (this.intentos() >= this.RONDA_TOTAL) {
        const gano = this._score() >= 3;
        this._end.set(true);
        this._finalMsg.set(
          gano
            ? `¡Ganaste! Aciertos ${this._score()}/${this.RONDA_TOTAL}`
            : `Perdiste. Aciertos ${this._score()}/${this.RONDA_TOTAL}`
        );

        // UI base del modal
        this._okTitle.set(gano ? '¡Ronda ganada!' : 'Ronda finalizada');
        this._okMsg.set(this._finalMsg());
        this._showOk.set(true);

        // === Contar la ronda localmente (la DB congela por pedido_id) ===
        this.partidasJugadas.update((v) => v + 1);

        // 👇 NUEVO: si NO puede premio (anónimo) → no escribir en DB
        if (!this.puedePremio()) {
          if (gano && this.partidasJugadas() === 1) {
            this._okMsg.set('¡Genial! Podés jugar todas las veces que quieras. Los descuentos se habilitan solo para clientes registrados.');
          }
          this.zone.run(() => this.cdr.detectChanges());
          return;
        }

        // Si es elegible: registrar solo la PRIMER ronda del pedido
        if (this.pedidoId && this.partidasJugadas() === 1) {
          try {
            const r = await this.juegos.registrarIntentoYAplicarDescuento(
              this.pedidoId,
              'mayor_menor',
              gano,
              DESCUENTO_PCT
            );

            if (gano) {
              this.descuentoAplicado.set(true);

              if (r.esPrimerIntento && r.descuentoAplicado) {
                this._okTitle.set('¡Felicitaciones!');
                this._okMsg.set(`Se aplicó un ${DESCUENTO_PCT}% de descuento 🎉`);
            } else if (r.esPrimerIntento && !r.descuentoAplicado) {
                this._okTitle.set('¡Ganaste!');
                this._okMsg.set('Fue tu primer intento, pero el pedido ya tenía descuento.');
              } else {
                // NO fue primer intento → explicar motivo real
                if (r.primerRegistro?.gano) {
                  this._okTitle.set('¡Ganaste!');
                  this._okMsg.set(`El descuento ya se obtuvo en el primer intento jugando ${r.primerRegistro.juego}.`);
                } else {
                  this._okTitle.set('¡Ganaste!');
                  this._okMsg.set(
                    `Ya se consumió el primer intento (jugando ${r.primerRegistro?.juego ?? 'otro juego'}) y no fue ganador. ` +
                    'El descuento solo aplica si ganás en el primer intento.'
                  );
                }
              }
            } else {
              // PERDIÓ en su primera ronda (para este pedido)
              if (r.esPrimerIntento) {
                this._okMsg.set('El descuento solo aplica si ganás en tu primer intento.');
              } else if (r.primerRegistro?.gano) {
                this._okMsg.set(`El descuento ya se obtuvo en el primer intento jugando ${r.primerRegistro.juego}.`);
              } else {
                this._okMsg.set(
                  `El primer intento ya se usó (jugando ${r.primerRegistro?.juego ?? 'otro juego'}) y no fue ganador.`
                );
              }
            }
          } catch {
            // silencioso: no rompemos la UX si falla el registro
          } finally {
            this._showOk.set(true);
          }
        }

        this.zone.run(() => this.cdr.detectChanges());
      } else {
        this.zone.run(() => this.cdr.detectChanges());
      }
    }, 180);
  }

  siguiente() {
    if (!this.revelada() || this.finished()) return;
    this.idx.update((i) => i + 1);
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
    // NO reseteamos partidasJugadas: el "primer intento" lo define la DB por pedido_id
  }

  private terminar(msg: string) {
    this._end.set(true);
    this._finalMsg.set(msg);
  }

  cerrarModalOk() {
    this._showOk.set(false);
  }

  // ====== DEV: simular victoria en primer intento con flujo real ======
  async devGanarAhora() {
    // 👇 NUEVO: bloquear para anónimos
    if (!this.puedePremio()) {
      this._okTitle.set('Aviso');
      this._okMsg.set('Los descuentos se habilitan solo para clientes registrados.');
      this._okBtn.set('Aceptar');
      this._showOk.set(true);
      return;
    }

    if (!this.pedidoId) {
      this._okTitle.set('Ups…');
      this._okMsg.set('No se detectó un pedido activo. Volvé desde “Mi Mesa”.');
      this._okBtn.set('Aceptar');
      this._showOk.set(true);
      return;
    }

    try {
      const r = await this.juegos.registrarIntentoYAplicarDescuento(
        this.pedidoId,
        'mayor_menor',
        true,
        DESCUENTO_PCT
      );

      if (r.esPrimerIntento && r.descuentoAplicado) {
        this._okTitle.set('¡Listo!');
        this._okMsg.set(`Se registró el primer intento y se aplicó el ${DESCUENTO_PCT}% de descuento 🎉`);
      } else if (r.esPrimerIntento && !r.descuentoAplicado) {
        this._okTitle.set('Aviso');
        this._okMsg.set('Fue primer intento, pero el pedido ya tenía descuento.');
      } else {
        // NO fue primer intento → dar motivo real
        if (r.primerRegistro?.gano) {
          this._okTitle.set('Aviso');
          this._okMsg.set(`El descuento ya se obtuvo en el primer intento jugando ${r.primerRegistro.juego}.`);
        } else {
          this._okTitle.set('Aviso');
          this._okMsg.set(
            `Ya se consumió el primer intento (jugando ${r.primerRegistro?.juego ?? 'otro juego'}) y no fue ganador. ` +
            'El descuento solo aplica si ganás en el primer intento.'
          );
        }
      }
    } catch (e: any) {
      this._okTitle.set('Error');
      this._okMsg.set(e?.message ?? 'No se pudo simular la victoria.');
    } finally {
      this._okBtn.set('Aceptar');
      this._showOk.set(true);
    }
  }
}
