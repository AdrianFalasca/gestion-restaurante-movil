import { Component, computed, signal } from '@angular/core';
import { IonContent, IonButton } from '@ionic/angular/standalone';
import { CommonModule } from '@angular/common';
import { OkModalComponent } from 'src/app/componentes/modales/ok-modal/ok-modal.component';
import { NavbarComponent } from "../../../comp-reutilizables/navbar/navbar.component"; // <-- TU MODAL

type Mark = 'X' | 'O' | null;

@Component({
  selector: 'app-tateti-page',
  standalone: true,
  imports: [IonContent, IonButton, CommonModule, OkModalComponent, NavbarComponent],
  templateUrl: './tateti.page.html',
  styleUrls: ['./tateti.page.scss'],
})
export class TatetiPage {
  // Juego
  board = signal<Mark[]>(Array(9).fill(null));
  finished = signal(false);
  turn = signal<'X' | 'O'>('X');
  thinking = signal(false);

  // Intentos y premio
  intentos = signal(0);                 // cuenta partidas completas
  descuentoAplicado = signal(false);    // evita doble aviso
  // Modal OK (mismo patrón que en TestComponent)
  mostrarModalOk = signal(false);
  titulo = signal('¡Felicitaciones!');
  mensaje = signal('Ganaste un descuento 🎉');
  botonAceptar = signal('Aceptar');

  private lines = [
    [0,1,2],[3,4,5],[6,7,8],
    [0,3,6],[1,4,7],[2,5,8],
    [0,4,8],[2,4,6]
  ];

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
    // IA simple: centro > ganar > bloquear > preferencia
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
      // cerró una partida → cuenta intento
      this.intentos.update(v => v + 1);

      // REGLA: solo si gana en el primer intento y aún no aplicó descuento
      if (w === 'X' && this.intentos() === 1 && !this.descuentoAplicado()) {
        this.onWinFirstTry();
      }
      return true;
    }
    return false;
  }

  private onWinFirstTry() {
    // 1) marcamos que ya aplicó para no repetir
    this.descuentoAplicado.set(true);

    // CARGAR DESCUENTO en la TABLA DE PEDIDO
    // CARGAR DESCUENTO en la TABLA DE PEDIDO
    // CARGAR DESCUENTO en la TABLA DE PEDIDO
    // CARGAR DESCUENTO en la TABLA DE PEDIDO

    

    // 3) abrimos tu modal OK (igual que en TestComponent)
    this.titulo.set('¡Felicitaciones!');
    this.mensaje.set('Ganaste un 10% de descuento 🎉'); // cambia el % si corresponde
    this.botonAceptar.set('Aceptar');
    this.mostrarModalOk.set(true);
  }

  cerrarModalOk() {
    this.mostrarModalOk.set(false);
    // Si querés, podés navegar de vuelta o refrescar el pedido acá
    // this.router.navigateByUrl('/pedido');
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
}
