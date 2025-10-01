import { Component, OnInit, inject, signal, computed } from '@angular/core';
import {
  IonContent, IonToolbar, IonTitle, IonButtons, IonButton, IonIcon,
  IonRefresher, IonRefresherContent, IonList, IonItem, IonLabel, IonBadge,
  IonSegment, IonSegmentButton, IonSpinner
} from '@ionic/angular/standalone';
import { CommonModule, DatePipe } from '@angular/common';
import { PedidosService} from 'src/app/servicios/pedidos.service';
import { NavbarComponent } from 'src/app/comp-reutilizables/navbar/navbar.component';
import { PedidoEstado } from 'src/app/enums/enums';
import { Pedido } from 'src/app/interfaces/interfaces';

type EstadoFiltro = PedidoEstado | 'todos';

@Component({
  selector: 'app-pedidos',
  standalone: true,
  templateUrl: './pedidos.page.html',
  styleUrls: ['./pedidos.page.scss'],
  imports: [
    CommonModule, DatePipe,
    IonContent, IonToolbar, IonTitle, IonButtons, IonButton, IonIcon,
    IonRefresher, IonRefresherContent, IonList, IonItem, IonLabel, IonBadge,
    IonSegment, IonSegmentButton, IonSpinner,
    NavbarComponent
  ]
})
export class PedidosPage implements OnInit {
  private pedidosSrv = inject(PedidosService);

  // 👇 Exponer el enum al template
  PedidoEstado = PedidoEstado;

  cargando = signal<boolean>(false);
  errorMsg = signal<string | null>(null);
  estado = signal<EstadoFiltro>('todos');

  pedidos = signal<Array<Pedido & { mesa_numero?: number | null; usuario_nombre?: string | null }>>([]);

  pageSize = 50;
  from = signal(0);
  total = signal<number | null>(null);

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

  ngOnInit(): void {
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

  // === FILTRO (segment) ===
  async cambiarEstadoFiltro(ev: CustomEvent) {
    const nuevo = (ev.detail?.value as EstadoFiltro) ?? 'todos';
    this.estado.set(nuevo);
    this.from.set(0);
    await this.cargar();
  }

  // === ACCIÓN (botones por pedido) ===
  async cambiarEstadoPedido(pedidoId: number, nuevoEstado: PedidoEstado) {
    try {
      await this.pedidosSrv.cambiarEstadoPedido(pedidoId, nuevoEstado);
      await this.cargar();
    } catch (e: any) {
      console.error(e);
      this.errorMsg.set(e?.message ?? 'No se pudo cambiar el estado');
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

  badgeColor(estado: PedidoEstado): string {
    switch (estado) {
      case PedidoEstado.Pendiente: return 'medium';
      case PedidoEstado.Solicitado: return 'warning';
      case PedidoEstado.Rechazado: return 'danger';
      case PedidoEstado.Confirmado: return 'primary';
      case PedidoEstado.EnPreparacion: return 'tertiary';
      case PedidoEstado.Listo: return 'success';
      case PedidoEstado.Entregado: return 'secondary';
      case PedidoEstado.Finalizado: return 'dark';
      default: return 'medium';
    }
  }
}
