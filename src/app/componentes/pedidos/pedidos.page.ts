import { lastValueFrom } from 'rxjs';
import { Component, OnInit, inject, signal, computed } from '@angular/core';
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
export class PedidosPage implements OnInit {
  private pedidosSrv = inject(PedidosService);
  private push = inject(PushService);

  PedidoEstado = PedidoEstado;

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

  toasts: { id: number; mensaje: string; tipo: 'success' | 'danger' | 'info'; duracion: number }[] = [];
  private nextId = 0;

  toast = signal<{ mensaje: string; tipo: 'success' | 'danger' | 'info'; duracion: number } | null>(null);

  private showToast(mensaje: string, tipo: 'success' | 'danger' | 'info' = 'info', duracion = 2500) {
    this.toast.set({ mensaje, tipo, duracion });
    setTimeout(() => this.toast.set(null), duracion + 200);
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

  get paginaActual(): number {
    return (this.from() / this.pageSize) + 1;
  }
  get totalPaginas(): number {
    return Math.max(1, Math.ceil((this.total() ?? 0) / this.pageSize));
  }

  // === Visibilidad de acciones ===
  mostrarRechazar(est: PedidoEstado) {
    return est === PedidoEstado.Solicitado;
  }
  mostrarConfirmar(est: PedidoEstado) {
    return est === PedidoEstado.Solicitado;
  }
  mostrarEntregar(est: PedidoEstado) {
    return est === PedidoEstado.Listo;
  }
  mostrarConfirmarPago(est: PedidoEstado) {
    return est === PedidoEstado.PagoPendiente;
  }

  private confirmando = new Set<number>();
  isConfirmando(id: number): boolean {
    return this.confirmando.has(id);
  }

  ngOnInit() {
    this.cargar();
  }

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

  async cambiarEstadoFiltro(ev: CustomEvent) {
    const nuevo = (ev.detail?.value as EstadoFiltro) ?? 'todos';
    this.estado.set(nuevo);
    this.from.set(0);
    await this.cargar();
  }

  async cambiarEstadoPedido(pedidoId: number, nuevoEstado: PedidoEstado) {
    const pedido = this.pedidos().find(p => p.id === pedidoId);
    const usuarioId = pedido?.usuario_id ?? null;

    try {
      await this.pedidosSrv.cambiarEstadoPedido(pedidoId, nuevoEstado);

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

      // ✅ Nuevo: si se confirmó, avisamos a cocina y barra genéricamente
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

      await this.cargar();
    } catch (e: any) {
      console.error(e);
      this.errorMsg.set(e?.message ?? 'No se pudo cambiar el estado');
      this.showToast('No se pudo cambiar el estado del pedido.', 'danger');
    }
  }

  async entregarPedido(pedidoId: number) {
    await this.cambiarEstadoPedido(pedidoId, PedidoEstado.Entregado);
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

  async toggleDetalle(id: number) {
    const set = new Set(this.expandedIds());
    const abrir = !set.has(id);
    abrir ? set.add(id) : set.delete(id);
    this.expandedIds.set(set);

    if (abrir && !this.getDetalle(id)) {
      await this.cargarDetalle(id);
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

  async confirmarPagoYLiberarMesa(pedidoId: number) {
    this.confirmando.add(pedidoId);
    try {
      const pedido = this.pedidos().find(p => p.id === pedidoId);
      const mesaId = (pedido as any)?.mesa_id ?? null;
      const mesaNum = pedido?.mesa_numero ?? null;
       const mensaje =  `El mozo confirmó el pago del cliente y liberó la mesa ${mesaNum}.`
      
      if (!mesaId) {
        this.showToast('No se encontró la mesa del pedido.', 'danger');
        return;
      }

      await this.pedidosSrv.confirmarPagoYLiberarMesa(pedidoId, mesaId);

      this.push.enviarPushPorRol(['duenio', 'supervisor'], 'Notificación a dueño y supervisor', mensaje)
        .subscribe({
          next: () => {
            this.showToast('Pago confirmado. Mesa liberada.', 'success');
          },
          error: () => {
            this.showToast('Error en la confirmación', 'danger');
          }
        });

      await this.cargar();
    } catch (e: any) {
      console.error(e);
      this.showToast(e?.message ?? 'No se pudo confirmar el pago', 'danger');
    } finally {
      this.confirmando.delete(pedidoId);
    }
  }

  // ✅ Función helper genérica para push a cocina y barra
  private async notificarSectoresGenerico(pedidoId: number) {
    const titulo = 'Nuevos items';
    const mensaje = 'Se agregaron items a tu sector.';
    const data = { route: '/' }; // Podés cambiar la ruta si querés abrir otra vista

    try {
      await Promise.allSettled([
        lastValueFrom(this.push.enviarPushPorRol(['cocinero'], titulo, `${mensaje} (Pedido #${pedidoId})`)),
        lastValueFrom(this.push.enviarPushPorRol(['bartender'], titulo, `${mensaje} (Pedido #${pedidoId})`)),
      ]);
    } catch (e) {
      console.error('[Push][Sectores][Genérico] error:', e);
    }
  }
}
