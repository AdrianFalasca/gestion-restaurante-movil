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
import { PushService } from 'src/app/servicios/push-service';
import { MesasService, MesaRow } from 'src/app/servicios/mesas-service';
import { RolPipePipe } from 'src/app/pipe/rol-pipe-pipe';
import { UpperCasePipe, TitleCasePipe } from '@angular/common';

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
    RolPipePipe,
    UpperCasePipe,
    IonBadge,
    TitleCasePipe,RouterLink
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

  /*readonly pedidoRecibido = computed(() => {
    const p = this.pedidoActual();
    return !!p && p.cliente_recibio === true;
  });*/

  // Toast manual
  toasts: { id: number; mensaje: string; tipo: 'success' | 'danger' | 'info'; duracion: number }[] = [];
  private nextId = 0;

  // Mesa asignada
  mesaAsignada = signal<MesaRow | null>(null);

  ultimoPedidoEstado: PedidoEstado | null = null;
  PedidoEstado = PedidoEstado;

  private supa = this.auth.supabaseService.supabase;
  private mesaChannel: ReturnType<typeof this.supa.channel> | null = null;
  private pedidoChannel: ReturnType<typeof this.supa.channel> | null = null; // <<< watcher de pedidos

  constructor(private router: Router) {}

  ngOnInit() {}

  async ionViewDidEnter() {
    await this.iniciarWatcherMesaAsignada();

    // Si ya hay un pedido actual seteado en el service, empezá a escucharlo
    const pid = (this.pedidos as any)?.getPedidoActualId?.() ?? null;
    if (pid) this.iniciarWatcherPedido(pid);
  }

  ngOnDestroy(): void {
    if (this.mesaChannel) {
      this.supa.removeChannel(this.mesaChannel);
      this.mesaChannel = null;
    }
    if (this.pedidoChannel) {
      this.supa.removeChannel(this.pedidoChannel);
      this.pedidoChannel = null;
    }
  }

  // ===== Helpers cache número de mesa =====
  private setMesaNumeroCache(n: number) { try { localStorage.setItem('miMesaNumero', String(n)); } catch {} }
  private getMesaNumeroCache(): number | null {
    try { const v = localStorage.getItem('miMesaNumero'); return v ? Number(v) : null; } catch { return null; }
  }
  private clearMesaNumeroCache() { try { localStorage.removeItem('miMesaNumero'); } catch {} }

  // ===== Watcher de PEDIDO (Realtime) =====
  private iniciarWatcherPedido(pedidoId: number) {
    // limpiar canal previo
    if (this.pedidoChannel) {
      this.supa.removeChannel(this.pedidoChannel);
      this.pedidoChannel = null;
    }

    this.pedidoChannel = this.supa
      .channel(`pedido-${pedidoId}`)
      .on(
        'postgres_changes',
        { schema: 'public', table: 'pedidos', event: '*', filter: `id=eq.${pedidoId}` },
        (payload: any) => {
          const row = payload?.new ?? payload?.record ?? null;

          this.zone.run(() => {
            if (payload.eventType === 'DELETE') {
              // El pedido se borró: limpiar estado
              this.pedidoActual.set(null);
              this.ultimoPedidoEstado = null;
              this.pedidoConfirmado.set(false);
              (this.pedidos as any)?.clearPedidoActualId?.();
              (this.pedidos as any)?.setCurrentPedidoId?.(null);
              return;
            }

            if (!row) return;

            // merge “parcial” con lo que ya tenés
            const prev = this.pedidoActual();
            const actualizado: Pedido = { ...(prev as any), ...(row as any) } as Pedido;
            this.pedidoActual.set(actualizado);

            const nuevoEstado = row['estado'] as PedidoEstado | undefined;
            if (nuevoEstado != null) {
              this.ultimoPedidoEstado = nuevoEstado;

              if (nuevoEstado === PedidoEstado.Confirmado) {
                this.pedidoConfirmado.set(true);
              }

              if (nuevoEstado === PedidoEstado.Finalizado) {
                this.pedidoConfirmado.set(false);
                (this.pedidos as any)?.clearPedidoActualId?.();
                (this.pedidos as any)?.setCurrentPedidoId?.(null);
              }
            }
            // cliente_recibio se refleja automáticamente vía this.pedidoActual()
          });
        }
      )
      .subscribe();
  }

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
      ).subscribe({ error: (err) => console.warn('[Push] error al maitre:', err) });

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

  // ===== Watcher de MESA (Realtime) =====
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
          // Limpieza de estado al perder mesa
          this.pedidoActual.set(null);
          this.ultimoPedidoEstado = null;
          this.pedidoConfirmado.set(false);
          (this.pedidos as any)?.clearPedidoActualId?.();
          (this.pedidos as any)?.setCurrentPedidoId?.(null);
          this.clearMesaNumeroCache();

          // cortar watcher de pedido
          if (this.pedidoChannel) {
            this.supa.removeChannel(this.pedidoChannel);
            this.pedidoChannel = null;
          }
          return;
        }

        // Tiene mesa
        this.enFila.set(false);
        this.setMesaNumeroCache(mesa.numero_de_mesa);
      });
    } catch (e) {
      console.error('Error refrescando mesa asignada:', e);
    }
  }

  // ===== Escanear SIEMPRE (valida mesa y orquesta pedido) =====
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

      // Chequear estado del último pedido (mesa + usuario)
      const ultimo = await this.pedidos.obtenerUltimoPedidoPorMesaUsuario(numeroQR, miUsuarioId);

      // Si NO hay último o está FINALIZADO → arrancar ciclo nuevo
      if (!ultimo || ultimo.estado === PedidoEstado.Finalizado) {
        this.pedidoActual.set(null);
        (this.pedidos as any)?.clearPedidoActualId?.();
        (this.pedidos as any)?.setCurrentPedidoId?.(null);

        const nuevo = await this.pedidos.getOrCreatePedidoPendiente({
          mesaNumero: numeroQR,
          usuarioId: miUsuarioId
        });

        this.pedidoActual.set(nuevo);
        this.ultimoPedidoEstado = nuevo.estado;
        (this.pedidos as any)?.setPedidoActualId?.(nuevo.id);
        (this.pedidos as any)?.setCurrentPedidoId?.(nuevo.id);

        // Comenzar a escuchar este pedido
        this.iniciarWatcherPedido(nuevo.id);

        await this.router.navigate(['/mesa', numeroQR]);
        return;
      }

      // Caso normal: hay último
      this.ultimoPedidoEstado = ultimo.estado;
      this.pedidoActual.set(ultimo);
      (this.pedidos as any)?.setPedidoActualId?.(ultimo.id);
      (this.pedidos as any)?.setCurrentPedidoId?.(ultimo.id);

      // Asegurate de escuchar los cambios de ese pedido
      this.iniciarWatcherPedido(ultimo.id);

      if (ultimo.estado === PedidoEstado.Confirmado) {
        // mostrar botón juegos en la Home
        this.pedidoConfirmado.set(true);
        return;
      }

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

    this.pedidos.setCurrentPedidoId?.(ped.id);

    this.push.enviarPushPorRol(['mozo'], 'Notificación al mozo', 'Cliente pidió la cuenta')
      .subscribe({
        next: () => this.mostrarToast('Cliente pidió la cuenta', 'success'),
        error: () => this.mostrarToast('Error push mozo', 'danger')
      });

    this.router.navigate(['/cuenta']);
  }
}
