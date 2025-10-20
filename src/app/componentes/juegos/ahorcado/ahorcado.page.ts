import { Component, inject, OnInit, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { SupabaseService } from 'src/app/servicios/supabase-service';
import { UsuarioService } from 'src/app/servicios/usuario-service';
import { AuthService } from 'src/app/servicios/auth-service';
import { Letra } from './letra.interface';
import { EstadoJuego } from './estadoJuego.enum';
import { IonicModule } from "@ionic/angular";
import { NavbarComponent } from '../../../comp-reutilizables/navbar/navbar.component';

// Pedido + descuento
import { PedidosService } from 'src/app/servicios/pedidos.service';
import { JuegosService } from 'src/app/servicios/juegos.service';

@Component({
  selector: 'app-ahorcado',
  templateUrl: './ahorcado.page.html',
  styleUrls: ['./ahorcado.page.scss'],
  standalone: true,
  imports: [CommonModule, FormsModule, IonicModule, NavbarComponent]
})
export class AhorcadoPage implements OnInit {
  sp = inject(SupabaseService);
  usuarios = inject(UsuarioService);
  auth = inject(AuthService);

  private pedidosSrv = inject(PedidosService);
  private juegosSrv = inject(JuegosService);

  readonly E = EstadoJuego;

  usuarioActual = signal<any[]>([]);
  abecedario: string[] = [
    'a','b','c','d','e','f','g',
    'h','i','j','k','l','m','n',
    'o','p','q','r','s','t','u',
    'v','w','x','y','z'
  ];
  bancoPalabras: string[] = ["programacion", "lenguaje", "aprobame"];
  arrayPalabra: Letra[] = [];

  estadoJuego: EstadoJuego.Jugando | EstadoJuego.Ganado | EstadoJuego.Perdido = EstadoJuego.Jugando;
  intentos = 0;
  intentosMax = 7;
  mensaje = '';

  images: string[] = [
    "https://swquydrhgbqepahokscj.supabase.co/storage/v1/object/public/juegos/hangman-0.png",
    "https://swquydrhgbqepahokscj.supabase.co/storage/v1/object/public/juegos/hangman-1.png",
    "https://swquydrhgbqepahokscj.supabase.co/storage/v1/object/public/juegos/hangman-2.png",
    "https://swquydrhgbqepahokscj.supabase.co/storage/v1/object/public/juegos/hangman-3.png",
    "https://swquydrhgbqepahokscj.supabase.co/storage/v1/object/public/juegos/hangman-4.png",
    "https://swquydrhgbqepahokscj.supabase.co/storage/v1/object/public/juegos/hangman-5.png",
    "https://swquydrhgbqepahokscj.supabase.co/storage/v1/object/public/juegos/hangman-6.png",
    "https://swquydrhgbqepahokscj.supabase.co/storage/v1/object/public/juegos/hangman-7.png",
  ];
  imagenUrl = this.images[0];

  puntuacion = signal<number>(0);
  nuevoRanking = signal<any[]>([]);
  idUsuarioACtual = signal<number>(0);

  // intento global por pedido
  pedidoId!: number;
  partidasJugadas = signal(0);
  descuentoAplicado = signal(false);

  ngOnInit() {
    this.inicializarJuego();

    this.auth.traerUsuarioActual().then((usuario) => {
      this.usuarioActual.set([usuario]);
      this.idUsuarioACtual.set(this.usuarioActual()[0]?.id ?? 0);
    });

    const id = this.pedidosSrv.pedidoActualId();
    if (id) this.pedidoId = id;
  }

  inicializarJuego() {
    this.intentos = 0;
    this.imagenUrl = this.images[0];
    const palabra = this.elegirPalabra(this.bancoPalabras);
    this.arrayPalabra = this.separarPalabraEnArray(palabra);
    this.estadoJuego = EstadoJuego.Jugando;
    this.mensaje = '';

    setTimeout(() => {
      this.abecedario.forEach((_, i) => {
        const b = document.getElementById('btn-' + i);
        if (b) { b.classList.remove('ok', 'bad'); b.removeAttribute('disabled'); }
      });
    });
  }

  numeroAleatorio(min: number, max: number) {
    return Math.floor(Math.random() * (max - min + 1) + min);
  }

  elegirPalabra(banco: string[]) {
    const i = this.numeroAleatorio(0, banco.length - 1);
    return banco[i].toLowerCase();
  }

  separarPalabraEnArray(palabra: string): Letra[] {
    return palabra.split('').map(l => ({ letra: l, adivinada: false }));
  }

  adivinarLetra(letra: string, arr: Letra[]) {
    let acerto = false;
    arr.forEach(item => {
      if (item.letra === letra) { item.adivinada = true; acerto = true; }
    });
    return { arrayPalabra: arr, acertoLetra: acerto };
  }

  comprobarSiGano(arr: Letra[]) {
    return arr.every(e => e.adivinada);
  }

  comprobarEstadoJuego(acerto: boolean, arr: Letra[]) {
    if (acerto) {
      if (this.comprobarSiGano(arr)) {
        this.finalizarJuego("¡Felicidades! Ganaste 🎉", 1, EstadoJuego.Ganado);
      }
    } else {
      this.intentos++;
      this.imagenUrl = this.images[this.intentos];
      if (this.intentos >= this.intentosMax) {
        this.finalizarJuego("Game Over.", -1, EstadoJuego.Perdido);
      }
    }
  }

  // ⚠️ Cambio principal: registrar SIEMPRE el resultado del PRIMER intento de este pedido (gane o pierda)
  async finalizarJuego(mensaje: string, puntos: number, estado: EstadoJuego) {
    this.mensaje = mensaje;
    this.puntuacion.set(this.puntuacion() + puntos);
    this.estadoJuego = estado;

    // si hay pedido y es la PRIMER partida de este pedido en Ahorcado (la DB congela globalmente)
    if (this.pedidoId && this.partidasJugadas() === 0) {
      const ganoPrimera = (estado === EstadoJuego.Ganado);

      try {
        const r = await this.juegosSrv.registrarIntentoYAplicarDescuento(
          this.pedidoId,
          'ahorcado',
          ganoPrimera,
          15 // %
        );

        if (ganoPrimera) {
          this.descuentoAplicado.set(true);

          if (r.esPrimerIntento && r.descuentoAplicado) {
            this.mensaje = '¡Felicitaciones! Se aplicó un 15% de descuento 🎉';
          } else if (r.esPrimerIntento && !r.descuentoAplicado) {
            this.mensaje = '¡Ganaste! Fue tu primer intento, pero el pedido ya tenía descuento.';
          } else {
            // NO fue primer intento
            this.mensaje = r.primerRegistro?.gano
              ? `¡Ganaste! El descuento ya se obtuvo en el primer intento jugando ${r.primerRegistro.juego}.`
              : `¡Ganaste! Pero el primer intento (jugando ${r.primerRegistro?.juego ?? 'otro juego'}) no fue ganador y ya se consumió. El descuento solo aplica si ganás en el primer intento.`;
          }
        } else {
          // Perdió en la primera
          if (r.esPrimerIntento) {
            this.mensaje = 'El descuento solo aplica si ganás en tu primer intento. Podés seguir jugando por diversión.';
          } else if (r.primerRegistro?.gano) {
            this.mensaje = `El descuento ya se obtuvo en el primer intento jugando ${r.primerRegistro.juego}.`;
          } else {
            this.mensaje = `El primer intento ya se usó (jugando ${r.primerRegistro?.juego ?? 'otro juego'}) y no fue ganador.`;
          }
        }
      } catch {
        // si falla el registro, no rompemos la UX
        if (ganoPrimera && !this.pedidoId) {
          this.mensaje = 'Ganaste en tu primer intento, pero no se detectó un pedido activo.';
        }
      }
    } else if (!this.pedidoId && estado === EstadoJuego.Ganado && this.partidasJugadas() === 0) {
      // no hay pedido activo: aclaración amable
      this.mensaje = 'Ganaste en tu primer intento, pero no se detectó un pedido activo. Volvé desde “Mi Mesa”.';
    }

    // ahora sí avanzamos el contador local de partidas
    this.partidasJugadas.update(v => v + 1);
  }

  presionarTecla(index: string) {
    const { arrayPalabra, acertoLetra } = this.adivinarLetra(this.abecedario[+index], this.arrayPalabra);
    this.cambiarColorBoton(index, acertoLetra);
    this.comprobarEstadoJuego(acertoLetra, arrayPalabra);
  }

  cambiarColorBoton(index: string, acerto: boolean) {
    const btn = document.getElementById("btn-" + index);
    if (btn) { btn.classList.remove('ok','bad'); btn.classList.add(acerto ? 'ok' : 'bad'); btn.setAttribute('disabled','true'); }
  }
}
