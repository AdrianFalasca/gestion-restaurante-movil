import { Component, inject, OnInit, OnDestroy, signal, NgZone, computed } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { IonContent, IonButton, IonIcon, IonSpinner, ToastController, IonBadge } from '@ionic/angular/standalone';
import { AuthService } from 'src/app/servicios/auth-service';
import { NavbarComponent } from '../../comp-reutilizables/navbar/navbar.component';
import { QrScannerService } from 'src/app/servicios/qr-scanner.service';
import { EsperaService } from 'src/app/servicios/espera-service';
import { Rol, PedidoEstado } from 'src/app/enums/enums';
import { PedidosService } from 'src/app/servicios/pedidos.service';
import { Pedido } from 'src/app/interfaces/interfaces';
// Push
import { PushService } from 'src/app/servicios/push-service';

// Mesas
import { MesasService, MesaRow } from 'src/app/servicios/mesas-service';
import { RolPipePipe } from 'src/app/pipe/rol-pipe-pipe';
import { UpperCasePipe, TitleCasePipe } from '@angular/common';
import { Title } from '@angular/platform-browser';

@Component({
  selector: 'app-home',
  templateUrl: 'home.page.html',
  styleUrls: ['home.page.scss'],
  standalone: true,
  imports: [
    IonContent,
    IonButton,
    IonIcon,
    IonSpinner,
    NavbarComponent,
    RouterLink,
    RolPipePipe, UpperCasePipe,
    IonBadge,
    TitleCasePipe
],
})
export class HomePage implements OnInit, OnDestroy {
  auth = inject(AuthService);
  private qr = inject(QrScannerService);
  private espera = inject(EsperaService);
  private toast = inject(ToastController);
  private push = inject(PushService);
  private mesas = inject(MesasService);
  private zone = inject(NgZone);
  private pedidos = inject(PedidosService);
  protected readonly Rol = Rol;

  // Estado de UI (signals)
  isScanning = signal(false);
  isJoining  = signal(false);
  scanned    = signal(false);
  enFila     = signal(false);
  private lastScanText: string | null = null;

  pedidoConfirmado = signal(false);

  readonly pedidoActual = signal<Pedido | null>(null);

readonly pedidoRecibido = computed(() => {
  const p = this.pedidoActual();
  return !!p && p.cliente_recibio === true;
});

// Toast:
  toasts: { id: number; mensaje: string; tipo: 'success' | 'danger' | 'info'; duracion: number }[] = [];
  private nextId = 0;

  // Mesa asignada
  mesaAsignada = signal<MesaRow | null>(null);

  ultimoPedidoEstado: PedidoEstado | null = null;

  PedidoEstado = PedidoEstado;


  private supa = this.auth.supabaseService.supabase;
  private mesaChannel: ReturnType<typeof this.supa.channel> | null = null;

  constructor(private router: Router) {}

  ngOnInit() {}

  async ionViewDidEnter() {
    await this.iniciarWatcherMesaAsignada();
  }

  ngOnDestroy(): void {
    if (this.mesaChannel) {
      this.supa.removeChannel(this.mesaChannel);
      this.mesaChannel = null;
    }
  }

  // ===== Helpers de cache de número de mesa =====
  private setMesaNumeroCache(n: number) { try { localStorage.setItem('miMesaNumero', String(n)); } catch {} }
  private getMesaNumeroCache(): number | null {
    try { const v = localStorage.getItem('miMesaNumero'); return v ? Number(v) : null; } catch { return null; }
  }
  private clearMesaNumeroCache() { try { localStorage.removeItem('miMesaNumero'); } catch {} }

  // === Flujo de QR / Lista de espera ===
  async escanearListaEspera() {
    if (this.isScanning()) return;
    this.isScanning.set(true);
    try {
      const txtRaw = await this.qr.leerTextoQR();
      if (!txtRaw) throw new Error('No se leyó ningún código');

      const txt = String(txtRaw).trim().toLowerCase();
      const esListaEspera =
        txt === 'lista_espera' ||
        txt.includes('lista_espera') ||
        txt.startsWith('http://') ||
        txt.startsWith('https://');

      if (!esListaEspera) throw new Error(`QR inválido para la sala de espera (leído: ${txtRaw})`);

      this.lastScanText = txtRaw;
      this.scanned.set(true);

      (await this.toast.create({
        message: 'QR válido ✔️ Elegí una opción: Entrar a la fila o Ver encuestas.',
        duration: 2200,
        color: 'tertiary',
      })).present();

    } catch (e: any) {
      (await this.toast.create({
        message: e?.message || 'Error al escanear',
        duration: 2600,
        color: 'danger',
      })).present();
    } finally {
      this.isScanning.set(false);
    }
  }

  async entrarAFila() {
    if (this.isJoining() || this.enFila()) return;
    this.isJoining.set(true);
    try {
      await this.espera.anotarme();
      this.enFila.set(true);

      (await this.toast.create({
        message: '¡Te anotamos en la lista de espera!',
        duration: 2000,
        color: 'success',
      })).present();

      this.push.enviarPushPorRolConLink(
        ['maitre'],
        'Asignar Mesa a Cliente',
        'Nuevo cliente se registró en la lista de espera.',
        '/maitre/asignar'
      ).subscribe({
        error: (err) => console.warn('[Push] error al maitre:', err),
      });

      await this.iniciarWatcherMesaAsignada();

    } catch (e: any) {
      (await this.toast.create({
        message: e?.message || 'No se pudo anotar en la lista',
        duration: 2600,
        color: 'danger',
      })).present();
    } finally {
      this.isJoining.set(false);
    }
  }

  verEncuestas() { this.router.navigateByUrl('/encuestas'); }
  resetEscaneo() { this.scanned.set(false); this.lastScanText = null; }

  // ===== Realtime: mesa asignada =====
  private async iniciarWatcherMesaAsignada() {
    const user = this.auth.usuarioActual;
    if (!user?.id) return;

    const uid = user.id;

    try {
      const mesa = await this.mesas.getMesaAsignadaDeUsuario(uid);
      this.zone.run(() => {
        this.mesaAsignada.set(mesa);
        if (mesa) {
          this.enFila.set(false);
          this.setMesaNumeroCache(mesa.numero_de_mesa);
        } else {
          this.clearMesaNumeroCache();
        }
      });
    } catch (e) {
      console.error('Error consulta inicial mesa asignada:', e);
    }

    if (this.mesaAsignada() && !this.enFila()) return;

    if (this.mesaChannel) {
      this.supa.removeChannel(this.mesaChannel);
      this.mesaChannel = null;
    }

    this.mesaChannel = this.supa
      .channel(`mesa-asignada-${uid}`)
      .on(
        'postgres_changes',
        { schema: 'public', table: 'mesas', event: 'UPDATE', filter: `usuario_asignado_id=eq.${uid}` },
        async () => { await this.refrescarMesaAsignada(uid); }
      )
      .on(
        'postgres_changes',
        { schema: 'public', table: 'mesas', event: 'INSERT', filter: `usuario_asignado_id=eq.${uid}` },
        async () => { await this.refrescarMesaAsignada(uid); }
      )
      .subscribe();
  }

  private async refrescarMesaAsignada(usuarioId: number) {
    try {
      const mesa = await this.mesas.getMesaAsignadaDeUsuario(usuarioId);
      this.zone.run(() => {
        const mesaAnterior = this.mesaAsignada();
        this.mesaAsignada.set(mesa);

        if (!mesa) {
          this.pedidoActual.set(null);
          this.ultimoPedidoEstado = null;
          this.pedidos.clearPedidoActualId();
          this.pedidos.setCurrentPedidoId(null);
          this.clearMesaNumeroCache();
          return;
}


        if (mesa) {
          this.enFila.set(false);
          this.setMesaNumeroCache(mesa.numero_de_mesa);

          if (this.mesaChannel) {
            this.supa.removeChannel(this.mesaChannel);
            this.mesaChannel = null;
          }
        } else {
          this.clearMesaNumeroCache();
        }
      });
    } catch (e) {
      console.error('Error refrescando mesa asignada:', e);
    }
  }

  // ===== Escanear SIEMPRE =====
  verMiMesa() {
    this.verMiMesaEscaneando();
  }

  async verMiMesaEscaneando() {
    try {
      const txt = await this.qr.leerTextoQR();
      if (!txt) throw new Error('No se leyó ningún QR');

      const numeroQR = this.mesas.parseMesaIdFromQr(String(txt));
      if (!numeroQR || Number.isNaN(numeroQR)) throw new Error('QR inválido: no se detectó número de mesa.');

      const asignadoId = await this.mesas.getUsuarioAsignadoIdPorNumero(numeroQR);
      const miUsuarioId = this.auth.usuarioActual?.id ?? null;

      if (miUsuarioId == null || asignadoId !== miUsuarioId || asignadoId == null) {
        (await this.toast.create({
          message: `El QR ${numeroQR} no corresponde a tu mesa asignada.`,
          duration: 2200,
          color: 'danger',
        })).present();
        return;
      }

      const numeroAsignadoActual = this.mesaAsignada()?.numero_de_mesa ?? null;
      if (numeroAsignadoActual == null || numeroAsignadoActual !== numeroQR) {
        (await this.toast.create({
          message: `El QR leído (${numeroQR}) no coincide con tu mesa asignada (${numeroAsignadoActual ?? '—'}).`,
          duration: 2600,
          color: 'warning',
        })).present();
        return;
      }

      // Cache opcional del número para otras vistas (chat)
      this.setMesaNumeroCache(numeroQR);

      // 👇 NUEVO: chequear estado del último pedido (mesa + usuario)
      const ultimo = await this.pedidos.obtenerUltimoPedidoPorMesaUsuario(numeroQR, miUsuarioId);


      /////////////////////////////////////////////////////////////////////////////
// Si NO hay último o el último quedó FINALIZADO ➜ arrancar ciclo nuevo
if (!ultimo || ultimo.estado === PedidoEstado.Finalizado) {
  // limpiar estado local de pedido
  this.pedidoActual.set(null);
  this.pedidos.clearPedidoActualId();
  this.pedidos.setCurrentPedidoId(null);

  // crear/obtener uno PENDIENTE y seguir flujo normal
  const nuevo = await this.pedidos.getOrCreatePedidoPendiente({
    mesaNumero: numeroQR,
    usuarioId: miUsuarioId
  });

  this.pedidoActual.set(nuevo);
  this.ultimoPedidoEstado = nuevo.estado;
  this.pedidos.setPedidoActualId(nuevo.id);

  await this.router.navigate(['/mesa', numeroQR]);
  return;
}

      this.ultimoPedidoEstado = ultimo ? ultimo.estado : null;  // 👈 solo el estado

        // guardá el pedido completo para poder leer cliente_recibio en el HTML
      this.pedidoActual.set(ultimo ?? null);

      if (ultimo && ultimo.estado === PedidoEstado.Confirmado) {
        // guardar el pedido actual pero no redigire
        this.pedidos.setPedidoActualId(ultimo.id);

      //  señal nueva para mostrar el boton de IR A JUEGOS!!
      //  señal nueva para mostrar el boton de IR A JUEGOS!!
      //  PARA SACARLA PONER EL FALSE DONDE SE ENECESITA
        this.pedidoConfirmado.set(true); 
        return;
      }

      // Caso normal: ir a la vista de la mesa
      await this.router.navigate(['/mesa', numeroQR]);

    } catch (e: any) {
      console.error(e);
      (await this.toast.create({
        message: e?.message ?? 'Error al escanear el QR.',
        duration: 2600,
        color: 'danger',
      })).present();
    }
  }

  irAlChatMesa() {
    const numero = this.mesaAsignada()?.numero_de_mesa ?? this.getMesaNumeroCache();
    if (!numero) return;
    this.router.navigate(['/chat/mesa', numero]);
  }

  irASalaDeJuegos() {
    this.router.navigate(['/juegos/sala-de-juegos']);
  }


  badgeColor(estado: PedidoEstado | string | number | null): string {
    switch (estado) {
      case PedidoEstado.Pendiente:
      case 'Pendiente':      return 'primary';

      case PedidoEstado.Solicitado:
      case 'Solicitado':     return 'warning';

      case PedidoEstado.Rechazado:
      case 'Rechazado':      return 'danger';

      case PedidoEstado.Confirmado:
      case 'Confirmado':     return 'success';

      case PedidoEstado.EnPreparacion:
      case 'EnPreparacion':  return 'tertiary';

      case PedidoEstado.Listo:
      case 'Listo':          return 'success';

      case PedidoEstado.Entregado:
      case 'Entregado':      return 'secondary';

      case PedidoEstado.Finalizado:
      case 'Finalizado':     return 'dark';

      default:               return 'primary';
    }
  }

   // ---------------------- TOAST ----------------------
  mostrarToast(mensaje: string, tipo: 'success' | 'danger' | 'info' = 'info') {
    const id = this.nextId++;
    this.toasts.push({ id, mensaje, tipo, duracion: 3000 });

   
    setTimeout(() => {
      this.toasts = this.toasts.filter(t => t.id !== id);
    }, 3000);
  }

  async irACuenta() {
  const ped = this.pedidoActual?.();
  if (!ped?.id) return; 

  this.pedidos.setCurrentPedidoId(ped.id);  
   
      this.push.enviarPushPorRol(['mozo'], 'Notificación al mozo', 'Cliente pidió la cuenta')
      .subscribe({
        next: () => {
          this.mostrarToast('Cliente pidió la cuenta', 'success');
        },
        error: () => {
          
          this.mostrarToast('Error push mozo', 'danger');
        }
      });

  this.router.navigate(['/cuenta']);
}

}
