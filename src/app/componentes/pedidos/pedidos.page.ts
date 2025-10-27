import { lastValueFrom } from 'rxjs';
import { Component, OnInit, OnDestroy, inject, signal, computed } from '@angular/core';
import {
  IonContent, IonToolbar, IonTitle, IonButtons, IonButton, IonIcon,
  IonRefresher, IonRefresherContent, IonList, IonItem, IonLabel, IonBadge,
  IonSegment, IonSegmentButton, IonSpinner, IonCardContent, IonCard
} from '@ionic/angular/standalone';
import { CommonModule, DatePipe, TitleCasePipe } from '@angular/common';

import { PedidosService, DetalleItem } from 'src/app/servicios/pedidos.service';
import { NavbarComponent } from 'src/app/comp-reutilizables/navbar/navbar.component';
import { PedidoEstado } from 'src/app/enums/enums';
import { PushService } from 'src/app/servicios/push-service';
import { ToastComponent } from 'src/app/comp-reutilizables/toast/toast.component';
import { Pedido } from 'src/app/interfaces/interfaces';
import { SaosaSpinnerComponent } from 'src/app/componentes/saosa-spinner/saosa-spinner.component';

import { FacturasService } from 'src/app/servicios/facturas.service';

type EstadoFiltro = PedidoEstado | 'todos';

@Component({
  selector: 'app-pedidos',
  standalone: true,
  templateUrl: './pedidos.page.html',
  styleUrls: ['./pedidos.page.scss'],
  imports: [
    IonCard, IonCardContent, IonSpinner,
    CommonModule, DatePipe,
    IonContent, IonToolbar, IonTitle, IonButtons, IonButton, IonIcon,
    IonRefresher, IonRefresherContent, IonList, IonItem, IonLabel, IonBadge,
    IonSegment, IonSegmentButton,
    NavbarComponent,
    ToastComponent, SaosaSpinnerComponent, TitleCasePipe,
  ]
})
export class PedidosPage implements OnInit, OnDestroy {
  private pedidosSrv = inject(PedidosService);
  private push = inject(PushService);

  private facturas = inject(FacturasService);


  PedidoEstado = PedidoEstado;

  // ====== State ======
  cargando = signal<boolean>(false);
  errorMsg = signal<string | null>(null);
  estado = signal<EstadoFiltro>('todos');

  pedidos = signal<Array<Pedido & { mesa_numero?: number | null; usuario_nombre?: string | null }>>([]);

  pageSize = 50;
  from = signal(0);
  total = signal<number | null>(null);

  expandedIds = signal<Set<number>>(new Set());

  private detallesCache = signal<Map<number, DetalleItem[]>>(new Map());
  private detallesLoading = signal<Set<number>>(new Set());

  // toasts “inline”
  toast = signal<{ mensaje: string; tipo: 'success' | 'danger' | 'info'; duracion: number } | null>(null);
  private showToast(mensaje: string, tipo: 'success' | 'danger' | 'info' = 'info', duracion = 2500) {
    this.toast.set({ mensaje, tipo, duracion });
    setTimeout(() => this.toast.set(null), duracion + 200);
  }

  // realtime
  private unsubLista?: () => void;                  // pedidos list
  private unsubDetalleMap = new Map<number, () => void>(); // detalle por pedido abierto
  private reloading = false; // debounce para recargas con paginación

  // ====== Getters auxiliares ======
  get paginaActual(): number {
    return (this.from() / this.pageSize) + 1;
  }
  get totalPaginas(): number {
    return Math.max(1, Math.ceil((this.total() ?? 0) / this.pageSize));
  }

  tituloEstado = computed(() => {
    const e = this.estado();
    switch (e) {
      case PedidoEstado.Pendiente: return 'Pendientes';
      case PedidoEstado.Solicitado: return 'Solicitados';
      case PedidoEstado.Rechazado: return 'Rechazados';
      case PedidoEstado.Confirmado: return 'Confirmados';
      case PedidoEstado.EnPreparacion: return 'En preparación';
      case PedidoEstado.Listo: return 'Listos';
      case PedidoEstado.Entregado: return 'Entregados';
      case PedidoEstado.Recibido: return 'Recibidos';
      case PedidoEstado.PagoPendiente: return 'Pendientes de pago';
      case PedidoEstado.Finalizado: return 'Finalizados';
      default: return 'Todos';
    }
  });

  // ====== Detalle cache helpers ======
  getDetalle(pedidoId: number): DetalleItem[] | undefined {
    return this.detallesCache().get(pedidoId);
  }
  isDetalleCargando(pedidoId: number): boolean {
    return this.detallesLoading().has(pedidoId);
  }
  private setDetalle(pedidoId: number, items: DetalleItem[]) {
    const m = new Map(this.detallesCache());
    m.set(pedidoId, items);
    this.detallesCache.set(m);
  }
  private setDetalleLoading(pedidoId: number, on: boolean) {
    const s = new Set(this.detallesLoading());
    on ? s.add(pedidoId) : s.delete(pedidoId);
    this.detallesLoading.set(s);
  }

  // ====== Visibilidad de acciones por estado ======
  mostrarRechazar(est: PedidoEstado)      { return est === PedidoEstado.Solicitado; }
  mostrarConfirmar(est: PedidoEstado)     { return est === PedidoEstado.Solicitado; }
  mostrarEntregar(est: PedidoEstado)      { return est === PedidoEstado.Listo; }
  mostrarConfirmarPago(est: PedidoEstado) { return est === PedidoEstado.PagoPendiente; }

  // estado de botones asincrónicos
  private confirmando = new Set<number>();
  isConfirmando(id: number): boolean {
    return this.confirmando.has(id);
  }

  // ====== Lifecycle ======
  async ngOnInit() {
    await this.cargar();
    this.iniciarRealtime();
  }

  ngOnDestroy(): void {
    this.detenerRealtime();
  }

  // ====== Carga inicial / paginación ======
  async cargar(refresher?: HTMLIonRefresherElement) {
    this.cargando.set(true);
    this.errorMsg.set(null);
    try {
      const total = await this.pedidosSrv.contarPedidos(this.estado());
      this.total.set(total);

      const filas = await this.pedidosSrv.listarPedidos({
        estado: this.estado(),
        limit: this.pageSize,
        from: this.from()
      });
      this.pedidos.set(filas);
    } catch (e: any) {
      console.error(e);
      this.errorMsg.set(e?.message ?? 'No se pudieron cargar los pedidos');
    } finally {
      this.cargando.set(false);
      refresher?.complete();
    }
  }

  async onRefresh(ev: any) {
    await this.cargar(ev.target as HTMLIonRefresherElement);
  }

  async siguiente() {
    const total = this.total() ?? 0;
    const nextFrom = this.from() + this.pageSize;
    if (nextFrom >= total) return;
    this.from.set(nextFrom);
    await this.cargar();
  }

  async anterior() {
    const prevFrom = Math.max(0, this.from() - this.pageSize);
    this.from.set(prevFrom);
    await this.cargar();
  }

  // ====== Cambio de filtro ======
  async cambiarEstadoFiltro(ev: CustomEvent) {
    const nuevo = (ev.detail?.value as EstadoFiltro) ?? 'todos';
    this.estado.set(nuevo);
    this.from.set(0);
    await this.cargar();
    this.reiniciarRealtime();
  }

  // ====== Acciones sobre pedidos ======
  async cambiarEstadoPedido(pedidoId: number, nuevoEstado: PedidoEstado) {
    const pedido = this.pedidos().find(p => p.id === pedidoId);
    const usuarioId = pedido?.usuario_id ?? null;

    try {
      await this.pedidosSrv.cambiarEstadoPedido(pedidoId, nuevoEstado);

      // Push al cliente si tiene usuario
      if (usuarioId) {
        const textoEstado =
          nuevoEstado === PedidoEstado.Rechazado ? 'rechazado' :
          nuevoEstado === PedidoEstado.Confirmado ? 'confirmado' :
          nuevoEstado === PedidoEstado.Entregado ? 'entregado' :
          nuevoEstado;

        const titulo =
          nuevoEstado === PedidoEstado.Rechazado ? 'Tu pedido fue rechazado' :
          nuevoEstado === PedidoEstado.Confirmado ? 'Tu pedido fue confirmado' :
          nuevoEstado === PedidoEstado.Entregado ? 'Tu pedido fue entregado' :
          `Pedido ${textoEstado}`;

        const mensaje = `Pedido #${pedidoId} ${textoEstado}.`;

        try {
          await lastValueFrom(this.push.enviarPushAUsuario(usuarioId, titulo, mensaje, { route: '/mis-pedidos' }));
        } catch (e) {
          console.error('[Push][Pedido] HTTP error:', e);
        }
      }

      // Notificar a sectores cuando se CONFIRMA
      if (nuevoEstado === PedidoEstado.Confirmado) {
        await this.notificarSectoresGenerico(pedidoId);
      }

      if (nuevoEstado === PedidoEstado.Rechazado) {
        this.showToast(`Se rechazó el pedido #${pedidoId}.`, 'danger');
      } else if (nuevoEstado === PedidoEstado.Confirmado) {
        this.showToast(`Se confirmó el pedido #${pedidoId}.!`, 'success');
      } else if (nuevoEstado === PedidoEstado.Entregado) {
        this.showToast(`Se marcó como ENTREGADO el pedido #${pedidoId}.`, 'success');
      } else {
        this.showToast(`Pedido #${pedidoId} actualizado.`, 'info');
      }

      // NOTA: no llamamos cargar() acá; Realtime hará el merge local.
      // Si por algún motivo no te llega el evento (p.ej. reglas), podés descomentar:
      // await this.cargar();

    } catch (e: any) {
      console.error(e);
      this.errorMsg.set(e?.message ?? 'No se pudo cambiar el estado');
      this.showToast('No se pudo cambiar el estado del pedido.', 'danger');
    }
  }

  async entregarPedido(pedidoId: number) {
    await this.cambiarEstadoPedido(pedidoId, PedidoEstado.Entregado);
  }

  async confirmarPagoYLiberarMesa(pedidoId: number) {
    this.confirmando.add(pedidoId);
    try {
      const pedido = this.pedidos().find(p => p.id === pedidoId);
      if (!pedido) {
        this.showToast('No se encontró el pedido en memoria.', 'danger');
        return;
      }

      const mesaId  = (pedido as any)?.mesa_id ?? null;
      const mesaNum = pedido?.mesa_numero ?? null;

      if (!mesaId) {
        this.showToast('No se encontró la mesa del pedido.', 'danger');
        return;
      }

      // 1) Generar y subir FACTURA (PDF)
      let numeroFactura: number | null = null;
      let urlFactura: string | null = null;

      try {
        const { numero, url } = await this.facturas.generarFactura(pedidoId);
        numeroFactura = numero;
        urlFactura = url;
      } catch (e: any) {
        console.error('[FACTURA] Error al generar/subir:', e);
        // ➜ Si querés bloquear el cierre cuando falla la factura, descomentá:
        // throw new Error('No se pudo generar la factura. Intente nuevamente.');
        // ➜ Si preferís continuar igual (cierra y libera), dejamos solo el aviso:
        this.showToast('No se pudo generar la factura (se continuará con el cierre).', 'danger');
      }

      // 2) Finalizar pedido + liberar mesa
      await this.pedidosSrv.confirmarPagoYLiberarMesa(pedidoId, mesaId);

      // 3) Notificaciones y UI
      const nroStr = numeroFactura != null ? String(numeroFactura).padStart(8, '0') : '—';
      const msg = numeroFactura != null
        ? `El mozo confirmó el pago y liberó la mesa ${mesaNum}. Factura #${nroStr}.`
        : `El mozo confirmó el pago y liberó la mesa ${mesaNum}. (Factura no generada)`;

      this.push.enviarPushPorRol(['duenio', 'supervisor'], 'Pago confirmado', msg)
        .subscribe({
          next: () => {
            if (numeroFactura != null) {
              this.showToast(`Pago confirmado. Mesa liberada. Factura: ${nroStr}`, 'success');
            } else {
              this.showToast('Pago confirmado. Mesa liberada. (Factura no generada)', 'success');
            }
          },
          error: () => this.showToast('Pago OK, pero falló la notificación.', 'danger'),
        });

      // (Opcional) Abrir o loguear link de factura
      if (urlFactura) {
        console.log('[FACTURA]', { numero: numeroFactura, url: urlFactura });
        // window.open(urlFactura, '_blank'); // si querés abrirla
      }

      // Realtime actualizará la lista; si no, forzá:
      // await this.cargar();

    } catch (e: any) {
      console.error('[ConfirmarPagoYLiberarMesa] error:', e);
      this.showToast(e?.message ?? 'No se pudo confirmar el pago', 'danger');
    } finally {
      this.confirmando.delete(pedidoId);
    }
  }



  // ====== Detalle ======
  async toggleDetalle(id: number) {
    const set = new Set(this.expandedIds());
    const abrir = !set.has(id);
    abrir ? set.add(id) : set.delete(id);
    this.expandedIds.set(set);

    if (abrir) {
      await this.cargarDetalle(id);

      // Suscribir realtime del detalle mientras el panel esté abierto
      if (!this.unsubDetalleMap.has(id)) {
        const unsub = this.pedidosSrv.subscribeDetallePedido(id, async () => {
          await this.cargarDetalle(id);
        });
        this.unsubDetalleMap.set(id, unsub);
      }
    } else {
      const unsub = this.unsubDetalleMap.get(id);
      if (unsub) { unsub(); this.unsubDetalleMap.delete(id); }
    }
  }

  private async cargarDetalle(pedidoId: number) {
    this.setDetalleLoading(pedidoId, true);
    try {
      const items = await this.pedidosSrv.obtenerDetallePedido(pedidoId);
      this.setDetalle(pedidoId, items);
    } catch (e) {
      console.error('[Detalle] error', e);
      this.showToast('No se pudo cargar el detalle del pedido', 'danger');
    } finally {
      this.setDetalleLoading(pedidoId, false);
    }
  }

  // ====== Realtime: alta/baja de canales ======
  private iniciarRealtime() {
    this.detenerRealtime();
    this.unsubLista = this.pedidosSrv.subscribePedidosLista(this.estado(), (ev) => this.onPedidosRealtime(ev));
  }

  private reiniciarRealtime() {
    this.iniciarRealtime();
  }

  private detenerRealtime() {
    if (this.unsubLista) { this.unsubLista(); this.unsubLista = undefined; }
    for (const unsub of this.unsubDetalleMap.values()) unsub();
    this.unsubDetalleMap.clear();
  }

  // ====== Merge local con eventos Realtime ======
  private async onPedidosRealtime(ev: { type: 'INSERT' | 'UPDATE' | 'DELETE'; row: any; old?: any }) {
    const usandoPaginacion = (this.total() ?? 0) > this.pageSize;
    const estadoFiltro = this.estado();

    const entraFiltro = (estado: string) =>
      estadoFiltro === 'todos' || estado === estadoFiltro;

    if (usandoPaginacion) return this.reloadSoft();

    const lista = [...this.pedidos()];
    const idx = lista.findIndex(p => p.id === ev.row.id);
    const estaba = idx !== -1;

    if (ev.type === 'INSERT') {
      if (entraFiltro(ev.row.estado) && !estaba) {
        this.pedidos.set([ev.row, ...lista]);
        this.total.set((this.total() ?? 0) + 1);
      }
      return;
    }

    if (ev.type === 'DELETE') {
      if (estaba) {
        lista.splice(idx, 1);
        this.pedidos.set(lista);
        this.total.set(Math.max(0, (this.total() ?? 0) - 1));
      }
      return;
    }

    // UPDATE
    const oldEstado = ev.old?.estado ?? ev.row.estado;
    const newEstado = ev.row.estado;

    const oldEntra = entraFiltro(oldEstado);
    const newEntra = entraFiltro(newEstado);

    if (!oldEntra && newEntra) {
      // Entró al filtro
      if (estaba) {
        lista[idx] = { ...lista[idx], ...ev.row };
        this.pedidos.set(lista);
      } else {
        this.pedidos.set([ev.row, ...lista]);
        this.total.set((this.total() ?? 0) + 1);
      }
      return;
    }

    if (oldEntra && !newEntra) {
      // Salió del filtro
      if (estaba) {
        lista.splice(idx, 1);
        this.pedidos.set(lista);
        this.total.set(Math.max(0, (this.total() ?? 0) - 1));
      }
      return;
    }

    // Sigue dentro del filtro
    if (estaba) {
      lista[idx] = { ...lista[idx], ...ev.row };
      this.pedidos.set(lista);
    } else if (newEntra) {
      this.pedidos.set([ev.row, ...lista]);
      this.total.set((this.total() ?? 0) + 1);
    }
  }

  private async reloadSoft() {
    if (this.reloading) return;
    this.reloading = true;
    setTimeout(async () => {
      await this.cargar();
      this.reloading = false;
    }, 250);
  }

  // ====== Push helpers ======
  private async notificarSectoresGenerico(pedidoId: number) {
    const titulo = 'Nuevos items';
    const mensaje = 'Se agregaron items a tu sector.';
    try {
      await Promise.allSettled([
        lastValueFrom(this.push.enviarPushPorRol(['cocinero'], titulo, `${mensaje} (Pedido #${pedidoId})`)),
        lastValueFrom(this.push.enviarPushPorRol(['bartender'], titulo, `${mensaje} (Pedido #${pedidoId})`)),
      ]);
    } catch (e) {
      console.error('[Push][Sectores][Genérico] error:', e);
    }
  }

  // ====== UI helpers ======
  badgeColor(estado: PedidoEstado): string {
    switch (estado) {
      case PedidoEstado.Pendiente: return 'medium';
      case PedidoEstado.Solicitado: return 'warning';
      case PedidoEstado.Rechazado: return 'danger';
      case PedidoEstado.Confirmado: return 'primary';
      case PedidoEstado.EnPreparacion: return 'tertiary';
      case PedidoEstado.Listo: return 'success';
      case PedidoEstado.Entregado: return 'secondary';
      case PedidoEstado.Recibido: return 'light';
      case PedidoEstado.PagoPendiente: return 'warning';
      case PedidoEstado.Finalizado: return 'dark';
      default: return 'medium';
    }
  }
}
