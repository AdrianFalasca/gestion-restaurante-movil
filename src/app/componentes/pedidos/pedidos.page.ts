import { lastValueFrom } from 'rxjs';
import { Component, OnInit, inject, signal, computed} from '@angular/core';
import {
  IonContent, IonToolbar, IonTitle, IonButtons, IonButton, IonIcon,
  IonRefresher, IonRefresherContent, IonList, IonItem, IonLabel, IonBadge,
  IonSegment, IonSegmentButton, IonSpinner, IonCardContent, IonCard } from '@ionic/angular/standalone';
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
  imports: [IonCard, IonCardContent, IonSpinner, 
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


  // Exponer enum al template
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

    // Toast: Luego hay que unificar estos dos toast 
  toasts: { id: number; mensaje: string; tipo: 'success' | 'danger' | 'info'; duracion: number }[] = [];
  private nextId = 0;

  // Estado del toast
  toast = signal<{ mensaje: string; tipo: 'success' | 'danger' | 'info'; duracion: number } | null>(null);

  // Helper toast
  private showToast(mensaje: string, tipo: 'success' | 'danger' | 'info' = 'info', duracion = 2500) {
    this.toast.set({ mensaje, tipo, duracion });
    setTimeout(() => this.toast.set(null), duracion + 200);
  }

  // Título por filtro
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

  // === Reglas de habilitación / visibilidad ===
  canRechazar(est: PedidoEstado) {
    return est === PedidoEstado.Solicitado;
  }
  canConfirmar(est: PedidoEstado) {
    return est === PedidoEstado.Solicitado;
  }
  // Se muestra el botón "Entregar" cuando está Listo
  mostrarEntregar(est: PedidoEstado) {
    return est === PedidoEstado.Listo;
  }

   /** IDs de pedidos que están siendo confirmados (para deshabilitar botón) */
  private confirmando = new Set<number>();

  /** Saber si un pedido está en "loading" de confirmación */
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

  // FILTRO
  async cambiarEstadoFiltro(ev: CustomEvent) {
    const nuevo = (ev.detail?.value as EstadoFiltro) ?? 'todos';
    this.estado.set(nuevo);
    this.from.set(0);
    await this.cargar();
  }

  // Acción genérica: cambiar estado
  async cambiarEstadoPedido(pedidoId: number, nuevoEstado: PedidoEstado) {
    const pedido = this.pedidos().find(p => p.id === pedidoId);
    const usuarioId = pedido?.usuario_id ?? null;

    try {
      await this.pedidosSrv.cambiarEstadoPedido(pedidoId, nuevoEstado);

      // Push opcional al usuario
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
          const resp: any = await lastValueFrom(
            this.push.enviarPushAUsuario(usuarioId, titulo, mensaje, { route: '/mis-pedidos' })
          );
          console.log('[Push][Pedido]', { pedidoId, usuarioId, resp });
        } catch (e) {
          console.error('[Push][Pedido] HTTP error:', e);
        }
      }

      // Feedback local
      if (nuevoEstado === PedidoEstado.Rechazado) {
        this.showToast(`Se rechazó el pedido #${pedidoId}.`, 'danger');
      } else if (nuevoEstado === PedidoEstado.Confirmado) {
      this.showToast(
          `Se confirmó el pedido #${pedidoId}.!`,
          'success'
        );      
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

  // Atajo para "Entregar"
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
      case PedidoEstado.Finalizado: return 'dark';
      default: return 'medium';
    }
  }

  async toggleDetalle(id: number) {
    const set = new Set(this.expandedIds());
    const abrir = !set.has(id);
    abrir ? set.add(id) : set.delete(id);
    this.expandedIds.set(set);

    // si lo abrimos y no está en caché, lo traemos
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


    // ---------------------- TOAST ----------------------
  mostrarToast(mensaje: string, tipo: 'success' | 'danger' | 'info' = 'info') {
    const id = this.nextId++;
    this.toasts.push({ id, mensaje, tipo, duracion: 3000 });

   
    setTimeout(() => {
      this.toasts = this.toasts.filter(t => t.id !== id);
    }, 3000);
  }

  
  async confirmarPagoYLiberarMesa(pedidoId: number) {
    
    this.confirmando.add(pedidoId);

    try {
      // buscar mesa_id desde la lista actual
      const pedido = this.pedidos().find(p => p.id === pedidoId);
      const mesaId = (pedido as any)?.mesa_id ?? null;

      if (!mesaId) {
        this.showToast('No se encontró la mesa del pedido.', 'danger');
        return;
      }

      
      await this.pedidosSrv.confirmarPagoYLiberarMesa(pedidoId, mesaId);

      this.push.enviarPushPorRol(['duenio', 'supervisor'], 'Notifcación a dueño y supervisor', 'Mozo confirmó pago y liberó mesa')
      .subscribe({
        next: () => {
          this.mostrarToast('Pago confirmado. Mesa liberada.', 'success');
        },
        error: () => {
          
          this.mostrarToast('Error en la confirmación', 'danger');
        }
      });

    
      await this.cargar();  // refrescar la lista
    } catch (e: any) {
      console.error(e);
      this.showToast(e?.message ?? 'No se pudo confirmar el pago', 'danger');
    } finally {
     
      this.confirmando.delete(pedidoId);
    }
  }

   
}
