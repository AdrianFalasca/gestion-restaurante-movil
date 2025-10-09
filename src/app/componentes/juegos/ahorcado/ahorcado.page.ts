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

// 👇 NUEVO: servicios para pedido + descuento (igual que en Tatetí)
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

  // 👇 NUEVO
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

  // 👇 NUEVO: intento “global” por partida y control de descuento
  pedidoId!: number;
  partidasJugadas = signal(0);
  descuentoAplicado = signal(false);

  ngOnInit() {
    // Iniciar partida de inmediato (para ver casilleros)
    this.inicializarJuego();

    // Cargar usuario en paralelo
    this.auth.traerUsuarioActual().then((usuario) => {
      this.usuarioActual.set([usuario]);
      this.idUsuarioACtual.set(this.usuarioActual()[0]?.id ?? 0);
    });

    // 👇 NUEVO: tomar pedido actual (igual que Tatetí)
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

    // Reset visual de teclas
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
        this.finalizarJuego("¡Felicidades! Sumaste 1 punto 🎉", 1, EstadoJuego.Ganado);
      }
    } else {
      this.intentos++;
      this.imagenUrl = this.images[this.intentos];
      if (this.intentos >= this.intentosMax) {
        this.finalizarJuego("Game Over. Perdiste 1 punto.", -1, EstadoJuego.Perdido);
      }
    }
  }

  finalizarJuego(mensaje: string, puntos: number, estado: EstadoJuego) {
    this.mensaje = mensaje;
    this.puntuacion.set(this.puntuacion() + puntos);
    this.estadoJuego = estado;

    // 👇 NUEVO: contar partida y, si ganó en la PRIMERA, intentar descuento
    this.partidasJugadas.update(v => v + 1);

    if (estado === EstadoJuego.Ganado && this.partidasJugadas() === 1 && !this.descuentoAplicado()) {
      this.onWinFirstTry(); // mismo flujo que en Tatetí
    }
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

  // 👇 NUEVO: mismo flujo “primer intento” que Tatetí, aplicado a Ahorcado
  private async onWinFirstTry() {
    this.descuentoAplicado.set(true);

    if (!this.pedidoId) {
      // No hay pedido activo: comunicamos en el UI del juego
      this.mensaje = 'Ganaste en tu primer intento, pero no se detectó un pedido activo. Volvé desde “Mi Mesa”.';
      return;
    }

    try {
      const r = await this.juegosSrv.registrarIntentoYAplicarDescuento(
        this.pedidoId,
        'ahorcado',
        true,       // gana
        15          // 15%
      );

      if (r.esPrimerIntento && r.descuentoAplicado) {
        this.mensaje = '¡Felicitaciones! Se aplicó un 15% de descuento 🎉';
      } else if (r.esPrimerIntento && !r.descuentoAplicado) {
        this.mensaje = '¡Ganaste! Fue tu primer intento, pero el pedido ya tenía descuento.';
      } else {
        this.mensaje = '¡Ganaste! Ya habías obtenido el descuento por tu primer intento en este pedido!!';
      }
    } catch {
      this.mensaje = 'Ganaste, pero no pudimos registrar el premio. Intentá de nuevo.';
    }
  }
}
