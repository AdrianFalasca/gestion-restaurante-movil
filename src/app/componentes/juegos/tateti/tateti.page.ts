import { Component, computed, signal, inject, OnInit } from '@angular/core';
import { IonContent, IonButton } from '@ionic/angular/standalone';
import { CommonModule } from '@angular/common';
import { OkModalComponent } from 'src/app/componentes/modales/ok-modal/ok-modal.component';
import { NavbarComponent } from '../../../comp-reutilizables/navbar/navbar.component';

import { PedidosService } from 'src/app/servicios/pedidos.service';
import { JuegosService } from 'src/app/servicios/juegos.service';
import { UsuarioService } from 'src/app/servicios/usuario-service';

type Mark = 'X' | 'O' | null;

@Component({
  selector: 'app-tateti-page',
  standalone: true,
  imports: [IonContent, IonButton, CommonModule, OkModalComponent, NavbarComponent],
  templateUrl: './tateti.page.html',
  styleUrls: ['./tateti.page.scss'],
})
export class TatetiPage implements OnInit {

  private pedidosSrv = inject(PedidosService);
  private juegosSrv = inject(JuegosService);
  private usuarioSrv = inject(UsuarioService);

  // id del pedido actual
  pedidoId!: number;

  // Juego
  board = signal<Mark[]>(Array(9).fill(null));
  finished = signal(false);
  turn = signal<'X' | 'O'>('X');
  thinking = signal(false);

  // Intentos y premio
  intentos = signal(0);
  descuentoAplicado = signal(false);

  // Elegibilidad (registrado = puede premio / anónimo = no)
  puedePremio = signal(false);

  // Modal OK
  mostrarModalOk = signal(false);
  titulo = signal('¡Felicitaciones!');
  mensaje = signal('Ganaste un descuento 🎉');
  botonAceptar = signal('Aceptar');

  private lines = [
    [0,1,2],[3,4,5],[6,7,8],
    [0,3,6],[1,4,7],[2,5,8],
    [0,4,8],[2,4,6]
  ];

  async ngOnInit(): Promise<void> {
    const id = this.pedidosSrv.pedidoActualId();
    if (id) this.pedidoId = id;

    // determinar si el usuario puede obtener premio (cliente registrado)
    try {
      const esReg = await this.usuarioSrv.esClienteRegistrado();
      this.puedePremio.set(esReg);
    } catch {
      this.puedePremio.set(false);
    }
  }

  message = computed(() => {
    if (this.finished()) return this.resultMessage();
    return this.turn() === 'X' ? 'Tu turno' : 'Turno del rival…';
  });

  onCell(i: number) {
    if (this.finished() || this.turn() !== 'X' || this.board()[i] || this.thinking()) return;
    const b = this.board().slice();
    b[i] = 'X';
    this.board.set(b);
    if (this.checkEnd()) return;

    // turno CPU
    this.turn.set('O');
    this.thinking.set(true);
    setTimeout(() => {
      const next = this.cpuMove(b);
      this.board.set(next);
      this.thinking.set(false);
      if (!this.checkEnd()) this.turn.set('X');
    }, 260);
  }

  private cpuMove(b: Mark[]) {
    b = b.slice();
    const win = this.findBest(b, 'O'); if (win !== -1) { b[win] = 'O'; return b; }
    const block = this.findBest(b, 'X'); if (block !== -1) { b[block] = 'O'; return b; }
    const pref = [4,0,2,6,8,1,3,5,7];
    const m = pref.find(i => b[i] === null);
    if (m !== undefined) b[m] = 'O';
    return b;
  }

  private findBest(b: Mark[], p: 'X'|'O') {
    for (const [a,c,d] of this.lines) {
      const line = [b[a], b[c], b[d]];
      if (line.filter(v => v === p).length === 2 && line.includes(null)) {
        if (b[a] === null) return a;
        if (b[c] === null) return c;
        if (b[d] === null) return d;
      }
    }
    return -1;
  }

  private winner(b = this.board()): Mark {
    for (const [a,c,d] of this.lines) if (b[a] && b[a] === b[c] && b[a] === b[d]) return b[a];
    return null;
  }
  private full(b = this.board()) { return b.every(x => x !== null); }

  private checkEnd() {
    const w = this.winner();
    if (w || this.full()) {
      this.finished.set(true);
      this.intentos.update(v => v + 1);

      // 1) PRIMER intento y ganó → premiar
      if (w === 'X' && this.intentos() === 1 && !this.descuentoAplicado()) {
        this.onWinFirstTry();
        return true;
      }

      // 2) PRIMER intento y NO ganó (perdió o empató) → registrar sin premio (y avisar)
      if (this.intentos() === 1 && w !== 'X') {
        this.onLoseFirstTry();
        return true;
      }

      // 3) NO es primer intento → mostrar explicación siempre
      this.onEndAfterFirst(w);
      return true;
    }
    return false;
  }

  // ganador en PRIMER intento → flujo real (registra intento + aplica %)
  private async onWinFirstTry() {
    this.descuentoAplicado.set(true);

    // si es anónimo: no llamamos al servicio, solo avisamos
    if (!this.puedePremio()) {
      this.titulo.set('¡Genial!');
      this.mensaje.set('Podés jugar todas las veces que quieras. Los descuentos se habilitan solo para clientes registrados.');
      this.botonAceptar.set('Aceptar');
      this.mostrarModalOk.set(true);
      return;
    }

    if (!this.pedidoId) {
      this.titulo.set('Ups…');
      this.mensaje.set('Ganaste en tu primer intento, pero no se detectó un pedido activo. Volvé desde “Mi Mesa”.');
      this.botonAceptar.set('Aceptar');
      this.mostrarModalOk.set(true);
      return;
    }

    try {
      const r = await this.juegosSrv.registrarIntentoYAplicarDescuento(
        this.pedidoId,
        'tateti',
        true, // ganó
        10    // 10% tateti
      );

      if (r.esPrimerIntento && r.descuentoAplicado) {
        this.titulo.set('¡Felicitaciones!');
        this.mensaje.set('Ganaste un 10% de descuento 🎉');
      } else if (r.esPrimerIntento && !r.descuentoAplicado) {
        this.titulo.set('¡Ganaste!');
        this.mensaje.set('Ganaste en el primer intento, pero el pedido ya tenía descuento.');
      } else {
        // NO fue primer intento: explicar por qué
        this.titulo.set('¡Ganaste!');
        if (r.primerRegistro?.gano) {
          this.mensaje.set(`El descuento ya se obtuvo en el primer intento jugando ${r.primerRegistro.juego}.`);
        } else {
          this.mensaje.set(
            `El primer intento de este pedido ya se usó (jugando ${r.primerRegistro?.juego ?? 'otro juego'}) y no fue ganador. ` +
            'El descuento solo aplica si ganás en el primer intento.'
          );
        }
      }
    } catch (e) {
      this.titulo.set('Ups…');
      this.mensaje.set('No pudimos registrar el premio. Intentá de nuevo.');
    } finally {
      this.botonAceptar.set('Aceptar');
      this.mostrarModalOk.set(true);
    }
  }

  // primer intento y NO ganó → registrar intento (gano=false) sin premio + avisar la regla
  private async onLoseFirstTry() {
    // si es anónimo: no registramos, solo avisamos
    if (!this.puedePremio()) {
      this.titulo.set('¡Casi!');
      this.mensaje.set('Los descuentos aplican solo para clientes registrados.');
      this.botonAceptar.set('Aceptar');
      this.mostrarModalOk.set(true);
      return;
    }

    if (!this.pedidoId) {
      // sin pedido activo: no registramos para no ensuciar datos
      this.titulo.set('¡Casi!');
      this.mensaje.set('El descuento se obtiene si ganás en tu primer intento. Volvé desde “Mi Mesa” para asociarlo a un pedido.');
      this.botonAceptar.set('Aceptar');
      this.mostrarModalOk.set(true);
      return;
    }

    try {
      await this.juegosSrv.registrarIntentoYAplicarDescuento(
        this.pedidoId,
        'tateti',
        false, // perdió o empató
        10     // ignorado porque no ganó (se pasa por firma)
      );

      // Aviso amable
      this.titulo.set('¡Casi!');
      this.mensaje.set('El descuento se obtiene si ganás en tu primer intento. ¡Probá otra vez!');
      this.botonAceptar.set('Aceptar');
      this.mostrarModalOk.set(true);
    } catch {
      // silencioso para no molestar al jugador
    }
  }

  // === NO es primer intento → mostrar explicación según cómo fue el 1er intento real ===
  private async onEndAfterFirst(w: Mark) {
    // si es anónimo: solo feedback local
    if (!this.puedePremio()) {
      if (w === 'X') this.titulo.set('¡Ganaste!');
      else if (w === 'O') this.titulo.set('Perdiste 😅');
      else this.titulo.set('Empate 🤝');

      this.mensaje.set('Los descuentos aplican solo para clientes registrados.');
      this.botonAceptar.set('Aceptar');
      this.mostrarModalOk.set(true);
      return;
    }

    if (!this.pedidoId) {
      // Igual damos feedback de resultado
      if (w === 'X') this.titulo.set('¡Ganaste!');
      else if (w === 'O') this.titulo.set('Perdiste 😅');
      else this.titulo.set('Empate 🤝');

      this.mensaje.set('El descuento solo aplica si ganás en tu primer intento y esté asociado a un pedido.');
      this.botonAceptar.set('Aceptar');
      this.mostrarModalOk.set(true);
      return;
    }

    try {
      // Llamamos al servicio igual: la PK evita reinsertar y nos devuelve el primerRegistro
      const r = await this.juegosSrv.registrarIntentoYAplicarDescuento(
        this.pedidoId,
        'tateti',
        w === 'X',  // resultado actual (solo para firma; si no es primer intento, no aplica)
        10
      );

      // Título según resultado de la partida actual
      if (w === 'X') this.titulo.set('¡Ganaste!');
      else if (w === 'O') this.titulo.set('Perdiste 😅');
      else this.titulo.set('Empate 🤝');

      // Mensaje según cómo fue el primer intento REAL del pedido
      if (r.primerRegistro?.gano) {
        this.mensaje.set(`El descuento ya se obtuvo en el primer intento jugando ${r.primerRegistro.juego}.`);
      } else {
        this.mensaje.set(
          `El primer intento de este pedido ya se usó (jugando ${r.primerRegistro?.juego ?? 'otro juego'}) y no fue ganador. ` +
          'El descuento solo aplica si ganás en el primer intento.'
        );
      }

      this.botonAceptar.set('Aceptar');
      this.mostrarModalOk.set(true);
    } catch {
      // silencio: no rompemos la UX si falla algo
    }
  }

  cerrarModalOk() {
    this.mostrarModalOk.set(false);
  }

  private resultMessage() {
    const w = this.winner();
    if (w === 'X') return '¡Ganaste! 🎉';
    if (w === 'O') return 'Perdiste 😅';
    return 'Empate 🤝';
  }

  reset() {
    this.board.set(Array(9).fill(null));
    this.finished.set(false);
    this.turn.set('X');
    this.thinking.set(false);
  }

  // === DEV: “Ganar ahora (primer intento)” usando el flujo real ===
  async devGanarAhora() {
    if (!this.pedidoId) {
      this.titulo.set('Ups…');
      this.mensaje.set('No se detectó un pedido activo.');
      this.botonAceptar.set('Aceptar');
      this.mostrarModalOk.set(true);
      return;
    }

    try {
      const r = await this.juegosSrv.registrarIntentoYAplicarDescuento(
        this.pedidoId,
        'tateti',
        true,  // ganó
        10     // %
      );

      this.titulo.set(r.descuentoAplicado ? '¡Listo!' : 'Aviso');

      if (r.esPrimerIntento) {
        this.mensaje.set(
          r.descuentoAplicado
            ? 'Se registró el primer intento y se aplicó el 10% de descuento.'
            : 'Se registró el primer intento, pero el pedido ya tenía descuento.'
        );
      } else {
        // NO fue primer intento: motivo real
        if (r.primerRegistro?.gano) {
          this.mensaje.set(`El descuento ya se obtuvo en el primer intento jugando ${r.primerRegistro.juego}.`);
        } else {
          this.mensaje.set(
            `Ya se consumió el primer intento (jugando ${r.primerRegistro?.juego ?? 'otro juego'}) y no fue ganador. ` +
            'El descuento solo aplica si ganás en el primer intento.'
          );
        }
      }
    } catch (e: any) {
      this.titulo.set('Error');
      this.mensaje.set(e?.message ?? 'No se pudo simular la victoria.');
    } finally {
      this.botonAceptar.set('Aceptar');
      this.mostrarModalOk.set(true);
    }
  }
}
