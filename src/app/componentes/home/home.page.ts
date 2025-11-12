import { lastValueFrom } from 'rxjs';
import { Component, inject, OnInit, OnDestroy, signal, NgZone } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { IonContent, IonButton, IonIcon, IonSpinner, ToastController, IonBadge, IonCardHeader, IonCard, IonCardTitle, IonCardContent } from '@ionic/angular/standalone';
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
import { SaosaSpinnerComponent } from 'src/app/componentes/saosa-spinner/saosa-spinner.component';
import { Browser } from '@capacitor/browser';
import { ProductoService } from 'src/app/servicios/producto-service';
import { dentroDeVentana } from 'src/app/utils/ventana-reserva';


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
    TitleCasePipe,
    RouterLink,
    SaosaSpinnerComponent,
    IonCardHeader,
    IonCard,
    IonCardTitle,
    IonCardContent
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

  private productosSrv = inject(ProductoService);

  protected readonly Rol = Rol;
  imgenDefecto: string = "assets/imgs/userAnon.png";

  // Estado de UI
  isScanning = signal(false);
  isJoining = signal(false);
  scanned = signal(false);
  enFila = signal(false);

  deliveryPrepMin = signal<number | null>(null);

  private lastScanText: string | null = null;

  pedidoConfirmado = signal(false);
  readonly pedidoActual = signal<Pedido | null>(null);

  mesaVerificada = signal(false);
  isVerificandoMesa = signal(false);
  verMenu = signal<MesaRow | null>(null);

  // NUEVO ➜ Pedido Delivery en curso
  deliveryPedido = signal<Pedido | null>(null);

  toasts: { id: number; mensaje: string; tipo: 'success' | 'danger' | 'info'; duracion: number }[] = [];
  private nextId = 0;

  ultimoPedidoEstado: PedidoEstado | null = null;
  PedidoEstado = PedidoEstado;

  private supa = this.auth.supabaseService.supabase;
  private mesaChannel: ReturnType<typeof this.supa.channel> | null = null;
  private pedidoChannel: ReturnType<typeof this.supa.channel> | null = null;
  private deliveryChannel: ReturnType<typeof this.supa.channel> | null = null; // 👈 NUEVO
  private deliveryDetalleChannel: ReturnType<typeof this.supa.channel> | null = null;


  constructor(private router: Router) {}

  ngOnInit() {}

  async ionViewDidEnter() {
    await this.iniciarWatcherMesaAsignada();

    const usuario = this.auth.usuarioActual;
    const uid = usuario?.id ?? null;

    // 👤 CLIENTE REGISTRADO: tu lógica actual
    if (uid && usuario?.rol === Rol.ClienteRegistrado) {
      const ped = await this.pedidos.obtenerUltimoDeliveryNoFinalizado(uid);
      this.deliveryPedido.set(ped);

      if (ped?.id) {
        await this.calcularEsperaPrepDelivery(ped.id);
        this.iniciarWatcherDelivery(ped.id);
        this.iniciarWatcherDeliveryDetalles(ped.id);
      } else {
        this.iniciarWatcherDelivery(null);
        this.iniciarWatcherDeliveryDetalles(null);
      }
    }

    // 🛵 DELIVERY: cargar pedido en curso (estado Repartidor)
    if (usuario?.rol === Rol.Delivery) {
      await this.cargarPedidoActualDeDelivery(); // <- la función que ajustamos antes
    }

    // Watcher del pedido de mesa (si existe)
    const pid = (this.pedidos as any)?.getPedidoActualId?.() ?? null;
    if (pid) this.iniciarWatcherPedido(pid);
  }


  private iniciarWatcherDeliveryDetalles(pedidoId: number | null) {
    if (this.deliveryDetalleChannel) {
      this.supa.removeChannel(this.deliveryDetalleChannel);
      this.deliveryDetalleChannel = null;
    }
    if (!pedidoId) return;

    this.deliveryDetalleChannel = this.supa
      .channel(`delivery-detalle-${pedidoId}`)
      .on(
        'postgres_changes',
        {
          schema: 'public',
          table: 'pedido_detalle',
          event: '*',                 // INSERT / UPDATE / DELETE
          filter: `pedido_id=eq.${pedidoId}`,
        },
        // debounce para evitar recalcular varias veces seguidas
        () => this.zone.run(() => this.recalcularPrepDebounced(pedidoId))
      )
      .subscribe();
  }



  // 🔹 Watcher realtime para pedido DELIVERY
  private iniciarWatcherDelivery(pedidoId: number | null) {
    if (this.deliveryChannel) {
      this.supa.removeChannel(this.deliveryChannel);
      this.deliveryChannel = null;
    }
    if (!pedidoId) return;

    this.deliveryChannel = this.supa
      .channel(`delivery-${pedidoId}`)
      .on(
        'postgres_changes',
        {
          schema: 'public',
          table: 'pedidos',
          event: '*',
          filter: `id=eq.${pedidoId}`
        },
        (payload: any) => {
          const row = payload?.new ?? payload?.record ?? null;

          this.zone.run(async () => {
            // Si borran el pedido → limpiar estado y canal
            if (payload.eventType === 'DELETE') {
              this.deliveryPedido.set(null);
              this.deliveryPrepMin.set(null);
              if (this.deliveryChannel) {
                this.supa.removeChannel(this.deliveryChannel);
                this.deliveryChannel = null;
              }
              return;
            }

            if (!row) return;

            // Merge suave con lo anterior
            const prev = this.deliveryPedido();
            const actualizado: Pedido = { ...(prev as any), ...(row as any) } as Pedido;

            // Siempre mostrarlo (incluso si queda en Finalizado)
            this.deliveryPedido.set(actualizado);

            // ♻️ Recalcular la espera de preparación con la misma heurística del Delivery
            if (actualizado?.id) {
              await this.calcularEsperaPrepDelivery(actualizado.id);
            }
          });
        }
      )
      .subscribe();
  }



  ngOnDestroy(): void {
    if (this.mesaChannel) this.supa.removeChannel(this.mesaChannel);
    if (this.pedidoChannel) this.supa.removeChannel(this.pedidoChannel);
    if (this.deliveryChannel) this.supa.removeChannel(this.deliveryChannel);
    if (this.deliveryDetalleChannel) this.supa.removeChannel(this.deliveryDetalleChannel); // 👈
  }


  // ===== Helpers cache número de mesa =====
  private setMesaNumeroCache(n: number) { try { localStorage.setItem('miMesaNumero', String(n)); } catch { } }
  private getMesaNumeroCache(): number | null {
    try { const v = localStorage.getItem('miMesaNumero'); return v ? Number(v) : null; } catch { return null; }
  }
  private clearMesaNumeroCache() { try { localStorage.removeItem('miMesaNumero'); } catch { } }

  // === Helpers verificación persistente ===
  private readonly LS_MESA_VERIFICADA = 'mesaVerificadaNumero';
  private setMesaVerificadaNumeroCache(n: number) { try { localStorage.setItem(this.LS_MESA_VERIFICADA, String(n)); } catch { } }
  private getMesaVerificadaNumeroCache(): number | null {
    try { const v = localStorage.getItem(this.LS_MESA_VERIFICADA); return v ? Number(v) : null; } catch { return null; }
  }
  private clearMesaVerificadaNumeroCache() { try { localStorage.removeItem(this.LS_MESA_VERIFICADA); } catch { } }

  private async calcularEsperaPrepDelivery(pedidoId: number) {
    try {
      // 1) resumen del pedido (producto_id, cantidad)
      const resumen = await this.pedidos.listarResumenPedido(pedidoId);

      // 2) tiempos por producto (tiempo_prep_min)
      const productos = await this.productosSrv.listarTodosConFotos();
      const tiempos = new Map<number, number>(
        productos.map(p => [Number(p.id), Number(p.tiempo_prep_min) || 0])
      );

      // 3) misma heurística que usás en DeliveryClientePage
      let totalMin = 0;
      let maxMin   = 0;
      let totalQty = 0;

      for (const it of resumen) {
        const qty = Number(it.cantidad) || 0;
        const t   = tiempos.get(Number(it.producto_id)) ?? 0;
        totalMin += t * qty;
        maxMin    = Math.max(maxMin, t);
        totalQty += qty;
      }

      let estimada = 0;
      if (totalQty > 0) {
        const factorParalelo = 2;
        estimada = Math.max(Math.ceil(totalMin / factorParalelo), maxMin);
        if (!isFinite(estimada) || estimada <= 0) estimada = 10;
      }

      this.deliveryPrepMin.set(estimada);
    } catch {
      // fallback: si hay items pero falló algo → 15
      this.deliveryPrepMin.set(15);
    }
  }


  private prepCalcTimer: any;
  private recalcularPrepDebounced(pedidoId: number) {
    clearTimeout(this.prepCalcTimer);
    this.prepCalcTimer = setTimeout(() => this.calcularEsperaPrepDelivery(pedidoId), 250);
  }



  // ===== Delivery: espera total (prep + envío 15m) =====
  entregaEstimadaMin(): number | null {
    const prep = this.deliveryPrepMin();       // viene de calcularEsperaPrepDelivery(pedidoId)
    if (prep == null) return null;             // sin items o aún no calculado
    return prep + 15;                          // misma regla que en DeliveryClientePage
  }

  prepSoloMin(): number | null {
    return this.deliveryPrepMin();
  }




  // ===== Watcher de PEDIDO (Realtime) =====
  private iniciarWatcherPedido(pedidoId: number) {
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
              this.pedidoActual.set(null);
              this.ultimoPedidoEstado = null;
              this.pedidoConfirmado.set(false);
              (this.pedidos as any)?.clearPedidoActualId?.();
              (this.pedidos as any)?.setCurrentPedidoId?.(null);
              return;
            }

            if (!row) return;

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


      if (!esListaEspera) {
        throw new Error(`Debe escanear QR de "Lista de Espera" para que le asignen una mesa.`);
      }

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
        duration: 3000,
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
        this.verMenu.set(mesa);

        if (mesa) {
          // restaurar verificación si coincide el cache
          const n = mesa.numero_de_mesa;
          const nVerif = this.getMesaVerificadaNumeroCache();
          this.mesaVerificada.set(nVerif === n);
          this.enFila.set(false);
          this.setMesaNumeroCache(n);
        } else {
          // sin mesa → limpiar todo
          this.mesaVerificada.set(false);
          this.clearMesaNumeroCache();
          this.clearMesaVerificadaNumeroCache();
        }
      });
    } catch (e) {
      console.error('Error consulta inicial mesa asignada:', e);
    }

    if (this.verMenu() && !this.enFila()) return;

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
        const mesaAnterior = this.verMenu();
        this.verMenu.set(mesa);

        if (!mesa) {
          // perdió mesa → limpiar todo
          this.pedidoActual.set(null);
          this.ultimoPedidoEstado = null;
          this.pedidoConfirmado.set(false);
          this.mesaVerificada.set(false);
          (this.pedidos as any)?.clearPedidoActualId?.();
          (this.pedidos as any)?.setCurrentPedidoId?.(null);
          this.clearMesaNumeroCache();
          this.clearMesaVerificadaNumeroCache();

          if (this.pedidoChannel) {
            this.supa.removeChannel(this.pedidoChannel);
            this.pedidoChannel = null;
          }
          return;
        }

        // Si cambió el número de mesa, pedir re-escaneo
        if (!mesaAnterior || mesaAnterior.numero_de_mesa !== mesa.numero_de_mesa) {
          this.mesaVerificada.set(false);
          this.setMesaNumeroCache(mesa.numero_de_mesa);
          this.clearMesaVerificadaNumeroCache();
        } else {
          // misma mesa → mantener
          this.setMesaNumeroCache(mesa.numero_de_mesa);
        }

        this.enFila.set(false);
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
    this.isVerificandoMesa.set(true);

    const txt = await this.qr.leerTextoQR();
    if (!txt) throw new Error('No se leyó ningún QR');

    const numeroQR = this.mesas.parseMesaIdFromQr(String(txt));
    if (!numeroQR || Number.isNaN(numeroQR)) throw new Error('QR inválido: no se detectó número de mesa.');

    const miUsuarioId = this.auth.usuarioActual?.id ?? null;
    if (miUsuarioId == null) throw new Error('No estás autenticado.');

    // 1) Validar que la mesa del QR esté asignada a este usuario
    const asignadoId = await this.mesas.getUsuarioAsignadoIdPorNumero(numeroQR);
    if (asignadoId !== miUsuarioId) {
      (await this.toast.create({
        message: `El QR no corresponde a tu mesa asignada.`,
        duration: 2200, color: 'danger',
      })).present();
      this.mesaVerificada.set(false);
      this.clearMesaVerificadaNumeroCache();
      return;
    }

    // 2) FAST-PATH: si hay reserva CONFIRMADA para ESA mesa dentro de ±45', hago check-in y ocupo
    const { data: mesaRow, error: eMesa } = await this.supa
      .from('mesas')
      .select('id, numero_de_mesa, estado, usuario_asignado_id')
      .eq('numero_de_mesa', numeroQR)
      .maybeSingle();
    if (eMesa) throw eMesa;
    if (!mesaRow) throw new Error('Mesa no encontrada.');

    const { data: rsv, error: eR } = await this.supa
      .from('reservas')
      .select('id, fecha_hora, estado, checked_in')
      .eq('cliente_id', miUsuarioId)
      .eq('mesa_id', mesaRow.id)
      .eq('estado', 'confirmada')
      .eq('checked_in', false)
      .order('fecha_hora', { ascending: false })
      .limit(1)
      .maybeSingle();
    if (eR) throw eR;

    if (rsv && dentroDeVentana(rsv.fecha_hora, 45)) {
      // check-in + ocupar
      const { error: eU1 } = await this.supa
        .from('reservas')
        .update({ checked_in: true, estado: 'checkin' })
        .eq('id', rsv.id);
      if (eU1) throw eU1;

      const { error: eU2 } = await this.supa
        .from('mesas')
        .update({ estado: 'ocupada' })
        .eq('id', mesaRow.id)
        .eq('usuario_asignado_id', miUsuarioId);
      if (eU2) throw eU2;

      // Estado local y feedback
      this.zone.run(() => {
        this.verMenu.set({ ...mesaRow, estado: 'ocupada' } as any);
        this.mesaVerificada.set(true);
        this.setMesaNumeroCache(numeroQR);
        this.setMesaVerificadaNumeroCache(numeroQR);
      });

      (await this.toast.create({
        message: `¡Bienvenido! Check-in realizado en mesa #${numeroQR}.`,
        duration: 2200, color: 'success',
      })).present();

      // Pedido (misma lógica que ya tenías)
      const ultimo = await this.pedidos.obtenerUltimoPedidoPorMesaUsuario(numeroQR, miUsuarioId);

      if (!ultimo || ultimo.estado === this.PedidoEstado.Finalizado) {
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
        this.iniciarWatcherPedido(nuevo.id);
      } else {
        this.ultimoPedidoEstado = ultimo.estado;
        this.pedidoActual.set(ultimo);
        (this.pedidos as any)?.setPedidoActualId?.(ultimo.id);
        (this.pedidos as any)?.setCurrentPedidoId?.(ultimo.id);
        this.iniciarWatcherPedido(ultimo.id);
        if (ultimo.estado === this.PedidoEstado.Confirmado) this.pedidoConfirmado.set(true);
      }

      return; // 👈 cortamos acá: fast-path completo
    }

    // 3) Fallback: no hay reserva en ventana → exigimos que coincida con verMenu()
    const numeroAsignadoActual = this.verMenu()?.numero_de_mesa ?? null;
    if (numeroAsignadoActual == null || numeroAsignadoActual !== numeroQR) {
      (await this.toast.create({
        message: `El QR leído (${numeroQR}) no coincide con tu mesa asignada (${numeroAsignadoActual ?? '—'}).`,
        duration: 2600, color: 'warning',
      })).present();
      this.mesaVerificada.set(false);
      this.clearMesaVerificadaNumeroCache();
      return;
    }

    // 4) Verificación normal (tu flujo original)
    this.setMesaNumeroCache(numeroQR);
    const ultimo = await this.pedidos.obtenerUltimoPedidoPorMesaUsuario(numeroQR, miUsuarioId);

    if (!ultimo || ultimo.estado === this.PedidoEstado.Finalizado) {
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
      this.iniciarWatcherPedido(nuevo.id);
    } else {
      this.ultimoPedidoEstado = ultimo.estado;
      this.pedidoActual.set(ultimo);
      (this.pedidos as any)?.setPedidoActualId?.(ultimo.id);
      (this.pedidos as any)?.setCurrentPedidoId?.(ultimo.id);
      this.iniciarWatcherPedido(ultimo.id);
      if (ultimo.estado === this.PedidoEstado.Confirmado) this.pedidoConfirmado.set(true);
    }

    this.mesaVerificada.set(true);
    this.setMesaVerificadaNumeroCache(numeroQR);

    (await this.toast.create({
      message: `Mesa verificada ✔️. Ya podés tocar "Ver menú".`,
      duration: 2200, color: 'tertiary',
    })).present();

  } catch (e: any) {
    console.error(e);
    this.mesaVerificada.set(false);
    this.clearMesaVerificadaNumeroCache();
    (await this.toast.create({
      message: e?.message ?? 'Error al escanear el QR.',
      duration: 2600, color: 'danger',
    })).present();
  } finally {
    this.isVerificandoMesa.set(false);
  }
}


  // Abre el menú de la mesa actual (usa asignada o cache)
  irAlMenu() {
    const numero = this.verMenu()?.numero_de_mesa ?? this.getMesaNumeroCache();
    if (!numero) return;
    this.router.navigate(['/mesa', numero]);
  }

  irADeliveryCliente(){
    this.router.navigate(['/delivery']);
  }

  irAlChatMesa() {
    const numero = this.verMenu()?.numero_de_mesa ?? this.getMesaNumeroCache();
    if (!numero) return;
    this.router.navigate(['/chat/mesa', numero]);
  }

  irASalaDeJuegos() {
    // 1️⃣ Si el usuario tiene un pedido activo en mesa (salón)
    const pedSalon = this.pedidoActual?.();
    if (this.verMenu?.() && pedSalon?.id) {
      this.pedidos.setPedidoActualId(pedSalon.id);
      this.router.navigate(['/juegos/sala-de-juegos']);
      return;
    }

    // 2️⃣ Si tiene un pedido de delivery activo
    const pedDelivery = this.deliveryPedido?.();
    if (pedDelivery?.id && pedDelivery.estado !== PedidoEstado.Finalizado) {
      this.pedidos.setPedidoActualId(pedDelivery.id);
      this.router.navigate(['/juegos/sala-de-juegos']);
      return;
    }

    // 3️⃣ Si no tiene ningún pedido activo
    console.warn('No se detectó un pedido activo (mesa o delivery).');
  }


  badgeColor(estado: PedidoEstado | string | number | null): string {
    switch (estado) {
      case PedidoEstado.Pendiente:
      case 'Pendiente': return 'primary';
      case PedidoEstado.Solicitado:
      case 'Solicitado': return 'warning';
      case PedidoEstado.Rechazado:
      case 'Rechazado': return 'danger';
      case PedidoEstado.Confirmado:
      case 'Confirmado': return 'success';
      case PedidoEstado.EnPreparacion:
      case 'EnPreparacion': return 'tertiary';
      case PedidoEstado.Listo:
      case 'Listo': return 'success';
      case PedidoEstado.Entregado:
      case 'Entregado': return 'secondary';
      case PedidoEstado.Finalizado:
      case 'Finalizado': return 'dark';
      default: return 'primary';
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

  irAVerMiPedido() {
    const numero = this.verMenu()?.numero_de_mesa ?? this.getMesaNumeroCache();
    if (!numero) {
      this.mostrarToast('No tenés mesa asignada o verificada.', 'info');
      return;
    }

    // (Opcional) Si no hay pedido en memoria, lo registramos para que MesaCliente lo use.
    const pid = this.pedidoActual()?.id ?? (this.pedidos as any)?.getPedidoActualId?.();
    if (pid) {
      this.pedidos.setCurrentPedidoId?.(pid);
    }

    // Deep-link al carrito
    this.router.navigate(['/mesa', numero], { queryParams: { carrito: '1' } });
  }

  async salirDeLaMesa() {
    try {
      // 1) Desuscribir watchers si están activos
      if (this.mesaChannel) {
        this.supa.removeChannel(this.mesaChannel);
        this.mesaChannel = null;
      }
      if (this.pedidoChannel) {
        this.supa.removeChannel(this.pedidoChannel);
        this.pedidoChannel = null;
      }

      // 2) Limpiar estado de pedido
      this.pedidoActual.set(null);
      this.ultimoPedidoEstado = null;
      this.pedidoConfirmado.set(false);
      (this.pedidos as any)?.clearPedidoActualId?.();
      (this.pedidos as any)?.setCurrentPedidoId?.(null);

      // 3) Limpiar estado de mesa y señales de UI
      this.verMenu.set(null);
      this.mesaVerificada.set(false);
      this.enFila.set(false);
      this.scanned.set(false);
      this.isJoining.set(false);
      this.isScanning.set(false);

      // 4) Limpiar caches locales
      this.clearMesaNumeroCache();
      this.clearMesaVerificadaNumeroCache();

      // (Opcional) Si tu backend libera la mesa cuando finaliza el pedido,
      // no hace falta desasignar aquí. Pero si tenés un método explícito para liberar:
      // const n = this.getMesaNumeroCache();
      // const uid = this.auth.usuarioActual?.id ?? null;
      // if (n && uid && (this.mesas as any)?.desasignarUsuarioDeMesa) {
      //   await (this.mesas as any).desasignarUsuarioDeMesa(n, uid);
      // }

      // 5) Navegar al inicio
      this.router.navigate(['/home']);

      // 6) Feedback
      (await this.toast.create({
        message: 'Sesión de mesa cerrada. ¡Hasta la próxima! 👋',
        duration: 2000,
        position: 'bottom',
        cssClass: 'toast-negro', // 👈 clase personalizada
      })).present();

    } catch (e) {
      console.error('Error al salir de la mesa:', e);
      (await this.toast.create({
        message: 'No pudimos cerrar la sesión de mesa.',
        duration: 2200,
        color: 'danger',
      })).present();
    }
  }

  get facturaUrlAnon(): string | null {
    return this.push.peekLastFacturaUrl();
  }

  async descargarFacturaAnon() {
    let url = this.facturaUrlAnon;

    if (!url) {
      console.log('[Factura] No encontrada en localStorage, buscando en Supabase...');
      const pedidoId = this.pedidoActual()?.id; // o el último pedido finalizado

      if (pedidoId) {
        try {
          // reconstruye el nombre del archivo según cómo se sube al bucket
          const nroStr = String(pedidoId).padStart(8, '0');
          const path = `factura-${nroStr}-pedido-${pedidoId}.pdf`;

          const { data: pub } = this.supa
            .storage
            .from('facturas_pdfs')
            .getPublicUrl(path);

          url = `${pub.publicUrl}?download=${encodeURIComponent(path)}`;
          this.push['setLastFacturaUrl'](url); // la guarda localmente para el futuro
        } catch (e) {
          console.error('[Factura] Error buscando en Supabase:', e);
        }
      }
    }

    if (url) {
      await Browser.open({ url });
    } else {
      const t = await this.toast.create({
        message: 'No se encontró la factura.',
        color: 'danger',
        duration: 3000,
        position: 'top'
      });
      await t.present();
    }
  }


  tieneMesaActiva(): boolean {
    const mesa = this.verMenu();
    const est  = this.ultimoPedidoEstado;
    // Hay mesa asignada y el pedido aún no terminó
    return !!mesa && est !== null && est !== this.PedidoEstado.Finalizado;
  }


  async confirmarRecepcionDelivery() {
    const ped = this.deliveryPedido?.();
    if (!ped?.id) return;

    try {
      // Entregado -> Recibido en backend
      await this.pedidos.confirmarRecepcionCliente(ped.id);

      // Reflejar en UI inmediatamente
      this.deliveryPedido.set({ ...(ped as any), estado: this.PedidoEstado.Recibido });

      this.mostrarToast('¡Gracias! Confirmaste la recepción.', 'success');

      // Asegurar que no queden query params colgados (por si venías con ?openCart=1&pago=1)
      if (this.router.url.includes('?')) {
        this.router.navigate(['/home'], { replaceUrl: true }); // permanece en Home, sin params
      }

      // Importante: NO navegar a /delivery ni setear openCart/pago acá.
    } catch (e: any) {
      this.mostrarToast(e?.message ?? 'No se pudo confirmar la recepción.', 'danger');
    }
  }



  async pedirCuentaDelivery() {
    const ped = this.deliveryPedido?.();
    if (!ped?.id) return;
    try {
      // Recibido -> PagoPendiente
      await this.pedidos.cambiarEstadoPedido(ped.id, PedidoEstado.PagoPendiente);

      // (Opcional) avisar a due/sup
      this.push.enviarPushPorRol(
        ['duenio','supervisor'],
        'Pago pendiente (delivery)',
        `El cliente pidió la cuenta del pedido #${ped.id}.`
      ).subscribe();

      this.mostrarToast('Listo. Tu pedido quedó en Pago pendiente.', 'success');
    } catch (e:any) {
      this.mostrarToast(e?.message ?? 'No se pudo pedir la cuenta.', 'danger');
    }
  }

  async salirDeDeliveryFinalizado() {
    try {
      // 🔹 Limpia el signal correctamente
      this.deliveryPedido.set(null);

      // 🔹 Limpia storage si lo usás
      localStorage.removeItem('deliveryPedidoWatched');

      // 🔹 Mensaje
      this.mostrarToast('Delivery finalizado. Podés hacer un nuevo pedido.', 'info');

      // 🔹 Redirige a home
      this.router.navigate(['/home']);
    } catch (e: any) {
      console.warn('Error al salir del delivery:', e);
    }
  }


  private async cargarPedidoActualDeDelivery() {
    if (this.auth.usuarioActual?.rol !== Rol.Delivery) return;

    try {
      const { data, error } = await this.supa
        .from('pedidos')
        .select('*')
        .eq('tipo_pedido', 'delivery')
        .eq('estado', PedidoEstado.Repartidor) // usa el enum que ya usás en el resto
        .order('fecha_hora', { ascending: false })
        .limit(1)
        .maybeSingle();

      if (error) throw error;

      const ped = data ?? null;
      this.deliveryPedido.set(ped);

      if (ped?.id) this.iniciarWatcherDelivery(ped.id);
    } catch (e) {
      console.warn('[Delivery] No se pudo cargar pedido en curso:', e);
      this.deliveryPedido.set(null);
    }
  }

  irACuentaDelivery() {
    const id = this.deliveryPedido()?.id;
    if (!id) return;
    this.pedidos.setCurrentPedidoId(id);
    this.router.navigate(['/cuenta-delivery']);
  }

  


}
