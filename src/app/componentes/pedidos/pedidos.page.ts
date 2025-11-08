import { lastValueFrom, Subscription, interval } from 'rxjs';
import { Component, OnInit, OnDestroy, inject, signal, computed } from '@angular/core';
import {
  IonContent, IonToolbar, IonTitle, IonButtons, IonButton, IonIcon,
  IonRefresher, IonRefresherContent, IonList, IonItem, IonLabel, IonBadge,
  IonSegment, IonSegmentButton, IonSpinner, IonCardContent, IonCard, IonModal
} from '@ionic/angular/standalone';
import { CommonModule, DatePipe, TitleCasePipe } from '@angular/common';

import { PedidosService, DetalleItem } from 'src/app/servicios/pedidos.service';
import { NavbarComponent } from 'src/app/comp-reutilizables/navbar/navbar.component';
import { PedidoEstado, Rol } from 'src/app/enums/enums';
import { PushService } from 'src/app/servicios/push-service';
import { ToastComponent } from 'src/app/comp-reutilizables/toast/toast.component';
import { Pedido } from 'src/app/interfaces/interfaces';
import { SaosaSpinnerComponent } from 'src/app/componentes/saosa-spinner/saosa-spinner.component';

import { FacturasService } from 'src/app/servicios/facturas.service';
import { UsuarioService } from 'src/app/servicios/usuario-service';
import { EmailService } from 'src/app/servicios/email-service';
import { AuthService } from 'src/app/servicios/auth-service';

// componente del mapa de ruta
import { RouteMapComponent } from 'src/app/comp-reutilizables/route-map/route-map.component';

type EstadoFiltro = PedidoEstado | 'todos';

type ToastData = {
  id: number;
  mensaje: string;
  tipo: 'success' | 'danger' | 'info';
  duracion: number;
};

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
    IonSegment, IonSegmentButton, IonModal,
    NavbarComponent,
    ToastComponent, SaosaSpinnerComponent, TitleCasePipe,
    RouteMapComponent,
  ]
})
export class PedidosPage implements OnInit, OnDestroy {
  private pedidosSrv   = inject(PedidosService);
  private push         = inject(PushService);
  private usuariosSrv  = inject(UsuarioService);
  private facturas     = inject(FacturasService);
  private emailService = inject(EmailService);
  private auth         = inject(AuthService);

  private readonly SOLO_CON_MESA = true;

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

  private TOAST = { short: 2500, normal: 4500, long: 6500, xl: 9000 };
  toast = signal<ToastData | null>(null);
  private _toastId = 0;
  private _toastQueue: ToastData[] = [];

  // Realtime + rol
  private unsubLista?: () => void;
  private unsubDetalleMap = new Map<number, () => void>();
  private reloading = false;
  private subRol?: Subscription;

  // ====== NUEVO: estado del modal de ruta ======
  verRutaOpen = signal<boolean>(false);
  selectedPedido = signal<(Pedido & { direccion_texto?: string | null; lat?: number | null; lng?: number | null }) | null>(null);

  // Coordenadas del local (ajustá si tenés otras más exactas).
  ORIGEN_LOCAL = { lat: -34.6606, lng: -58.3646 };

  // ====== Getters ======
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
      case PedidoEstado.EntregadoARepartidor: return 'Para retirar';
      case PedidoEstado.Repartidor: return 'En camino';
      case PedidoEstado.Entregado: return 'Entregados';
      case PedidoEstado.Recibido: return 'Recibidos';
      case PedidoEstado.PagoPendiente: return 'Pendientes de pago';
      case PedidoEstado.Finalizado: return 'Finalizados';
      default: return 'Todos';
    }
  });

  // ====== UI helpers: detalle cache ======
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

  private esRol(rol: Rol | string | undefined, r: Rol): boolean {
    if (!rol) return false;
    const raw = (typeof rol === 'string' ? rol : String(rol)).toLowerCase();
    return raw === String(r).toLowerCase();
  }

  get esDelivery(): boolean {
    const rol = this.auth.usuarioActual?.rol as Rol | string | undefined;
    return this.esRol(rol, Rol.Delivery);
  }

  // ====== Visibilidad de acciones por estado ======
  mostrarRechazar(est: PedidoEstado)      { return est === PedidoEstado.Solicitado; }
  mostrarConfirmar(est: PedidoEstado)     { return est === PedidoEstado.Solicitado; }
  mostrarEntregar(est: PedidoEstado)      { return est === PedidoEstado.Listo; }
  mostrarConfirmarPago(est: PedidoEstado) { return est === PedidoEstado.PagoPendiente; }
  mostrarMarcarEntregado(est: PedidoEstado) { return est === PedidoEstado.Repartidor; }
  // NUEVO: botón del repartidor para confirmar que retiró
  mostrarConfirmarRetiro(est: PedidoEstado) { return est === PedidoEstado.EntregadoARepartidor; }

  mostrarConfirmarPagoDelivery(p: any): boolean {
    if (!p) return false;
    const rol = this.auth.usuarioActual?.rol as Rol | string | undefined;
    const esDuenio     = this.esRol(rol, Rol.Duenio);
    const esSupervisor = this.esRol(rol, Rol.Supervisor);
    return (esDuenio || esSupervisor)
      && p.tipo_pedido === 'delivery'
      && (p.mesa_id == null)
      && p.estado === PedidoEstado.PagoPendiente;
  }

  // Mostrar botón "Confirmar pago y liberar mesa" SOLO para Mozo en SALÓN cuando está PAGO_PENDIENTE
  mostrarConfirmarPagoSalon(p: any): boolean {
    if (!p) return false;
    const rol = this.auth.usuarioActual?.rol as Rol | string | undefined;
    const esMozo = this.esRol(rol, Rol.Mozo);
    return esMozo
      && p.tipo_pedido === 'salon'
      && p.mesa_id != null
      && p.estado === PedidoEstado.PagoPendiente;
  }

  // estado de botones asincrónicos
  private confirmando = new Set<number>();
  isConfirmando(id: number): boolean {
    return this.confirmando.has(id);
  }

  // ====== Filtros por rol ======
  private filtrosPorRol(): { soloConMesa?: boolean; soloSinMesa?: boolean; tipo_pedido?: 'salon' | 'delivery' } {
    const rolRaw = (this.auth.usuarioActual?.rol ?? '') as string | Rol;
    const rol = (typeof rolRaw === 'string' ? rolRaw : String(rolRaw)).toLowerCase();

    const esDuenio     = rol === String(Rol.Duenio).toLowerCase();
    const esSupervisor = rol === String(Rol.Supervisor).toLowerCase();
    const esMozo       = rol === String(Rol.Mozo).toLowerCase();
    const esMaitre     = rol === String(Rol.Maitre).toLowerCase();
    const esDelivery   = rol === String(Rol.Delivery).toLowerCase();

    if (esDuenio || esSupervisor) return { soloSinMesa: true, tipo_pedido: 'delivery' };
    if (esMozo || esMaitre) return { soloConMesa: true, tipo_pedido: 'salon' };
    if (esDelivery) return { soloSinMesa: true, tipo_pedido: 'delivery' };
    return {};
  }

  private async esperarRol(maxMs = 4000): Promise<void> {
    const start = Date.now();
    while (true) {
      const rol = (this.auth.usuarioActual as any)?.rol;
      if (rol) return;
      if (Date.now() - start > maxMs) return;
      await new Promise(r => setTimeout(r, 60));
    }
  }

  // ====== Lifecycle ======
  async ngOnInit() {
    await this.esperarRol();

    if (this.esDelivery) {
      // por defecto mostrar “Para retirar”
      this.estado.set(PedidoEstado.EntregadoARepartidor);
    }

    this.subRol = interval(2000).subscribe(() => {
      const filtros = this.filtrosPorRol();
      if (!this.pedidos().length) return;
      const primerPedido = this.pedidos()?.[0];
      const yaMostrandoDelivery = !!primerPedido && primerPedido.tipo_pedido === 'delivery';
      const yaMostrandoSalon    = !!primerPedido && primerPedido.tipo_pedido === 'salon';
      const debeSerDelivery = filtros.tipo_pedido === 'delivery';
      const debeSerSalon    = filtros.tipo_pedido === 'salon';

      if ((debeSerDelivery && !yaMostrandoDelivery) || (debeSerSalon && !yaMostrandoSalon)) {
        this.reiniciarPorCambioDeRol();
      }
    });

    await this.cargar();
    this.iniciarRealtime();
  }

  ngOnDestroy(): void {
    this.detenerRealtime();
    this.subRol?.unsubscribe();
  }

  private reiniciarPorCambioDeRol() {
    this.from.set(0);
    this.cargar();
    this.reiniciarRealtime();
  }

  // ====== Carga inicial / paginación ======
  async cargar(refresher?: HTMLIonRefresherElement) {
    this.cargando.set(true);
    this.errorMsg.set(null);
    try {
      let filtros = this.filtrosPorRol();
      if (!('soloConMesa' in filtros) && !('soloSinMesa' in filtros)) {
        await this.esperarRol();
        filtros = this.filtrosPorRol();
      }

      const total = await this.pedidosSrv.contarPedidos(this.estado(), { ...filtros });
      this.total.set(total);

      const filas = await this.pedidosSrv.listarPedidos({
        estado: this.estado(),
        limit: this.pageSize,
        from: this.from(),
        ...filtros,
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

      if (usuarioId) {
        const textoEstado =
          nuevoEstado === PedidoEstado.Rechazado ? 'rechazado' :
          nuevoEstado === PedidoEstado.Confirmado ? 'confirmado' :
          nuevoEstado === PedidoEstado.Entregado ? 'entregado' :
          nuevoEstado === PedidoEstado.Repartidor ? 'en camino' :
          nuevoEstado === PedidoEstado.EntregadoARepartidor ? 'entregado al repartidor' :
          nuevoEstado;

        const titulo =
          nuevoEstado === PedidoEstado.Rechazado ? 'Tu pedido fue rechazado' :
          nuevoEstado === PedidoEstado.Confirmado ? 'Tu pedido fue confirmado' :
          nuevoEstado === PedidoEstado.Repartidor ? 'Tu pedido está en camino 🚚' :
          nuevoEstado === PedidoEstado.Entregado ? 'Tu pedido fue entregado' :
          nuevoEstado === PedidoEstado.EntregadoARepartidor ? 'Tu pedido fue entregado al repartidor' :
          `Pedido ${textoEstado}`;

        const mensaje = `Pedido #${pedidoId} ${textoEstado}.`;

        // notificar al cliente: solo en algunos estados tiene sentido
        if ([PedidoEstado.Rechazado, PedidoEstado.Confirmado, PedidoEstado.Repartidor, PedidoEstado.Entregado].includes(nuevoEstado)) {
          try {
            await lastValueFrom(this.push.enviarPushAUsuario(usuarioId, titulo, mensaje, { route: '/mis-pedidos' }));
          } catch (e) {
            console.error('[Push][Pedido] HTTP error:', e);
          }
        }
      }

      if (nuevoEstado === PedidoEstado.Confirmado) {
        await this.notificarSectoresGenerico(pedidoId);
      }

      if (nuevoEstado === PedidoEstado.Rechazado) {
        this.showToast(`Se rechazó el pedido #${pedidoId}.`, 'danger');
      } else if (nuevoEstado === PedidoEstado.Confirmado) {
        this.showToast(`Se confirmó el pedido #${pedidoId}.!`, 'success');
      } else if (nuevoEstado === PedidoEstado.EntregadoARepartidor) {
        this.showToast(`Pedido #${pedidoId} entregado al repartidor.`, 'success');
        // avisar a delivery que hay uno para retirar
        this.push.enviarPushPorRol(
          ['delivery'],
          'Pedido para retirar',
          `Pedido #${pedidoId} está listo para retiro.`
        ).subscribe({
          next: () => console.log('[Push] Notificado a delivery (para retirar)'),
          error: (err) => {
            console.error('[Push] Error al notificar a delivery:', err);
            this.showToast('No se pudo notificar al repartidor.', 'danger');
          },
        });
      } else if (nuevoEstado === PedidoEstado.Repartidor) {
        this.showToast(`Pedido #${pedidoId} en camino.`, 'success');
      } else if (nuevoEstado === PedidoEstado.Entregado) {
        this.showToast(`Se marcó como ENTREGADO el pedido #${pedidoId}.`, 'success');
      } else {
        this.showToast(`Pedido #${pedidoId} actualizado.`, 'info');
      }

      // ✅ Actualización optimista de la UI: refleja el cambio inmediato
      this.actualizarPedidoLocal(pedidoId, { estado: nuevoEstado as any });

    } catch (e: any) {
      console.error(e);
      this.errorMsg.set(e?.message ?? 'No se pudo cambiar el estado');
      this.showToast('No se pudo cambiar el estado del pedido.', 'danger');
    }
  }

  // Dueño/Supervisor: ENTREGAR (Listo -> EntregadoARepartidor)
  async entregarPedido(pedidoId: number) {
    const rol = this.auth.usuarioActual?.rol as Rol | undefined;

    const esDuenio = rol === Rol.Duenio;
    const esSupervisor = rol === Rol.Supervisor;

    if (esDuenio || esSupervisor) {
      await this.cambiarEstadoPedido(pedidoId, PedidoEstado.EntregadoARepartidor);
    } else {
      // (para salón) mozo/maitre pueden marcar ENTREGADO
      await this.cambiarEstadoPedido(pedidoId, PedidoEstado.Entregado);
    }
  }

  async confirmarRetiroPorDelivery(pedidoId: number) {
    if (!this.esDelivery) return;

    try {
      await this.cambiarEstadoPedido(pedidoId, PedidoEstado.Repartidor);
      this.actualizarPedidoLocal(pedidoId, { estado: PedidoEstado.Repartidor as any });
      this.showToast('¡Pedido retirado! En camino al cliente.', 'success');

      // ==============================
      // 🟢 PUSHES
      // ==============================
      // duenio y Supervisor
      this.push.enviarPushPorRol(
        ['duenio', 'supervisor'],
        'Pedido en camino 🚚',
        `El delivery retiró el pedido #${pedidoId} y ya salió hacia el cliente.`
      ).subscribe({
        next: () => console.log('[Push] Enviada a mozo y supervisor'),
        error: (err) => console.warn('[Push] Error mozo/supervisor', err),
      });

      // Cliente
      this.push.enviarPushPorRol(
        ['cliente_registrado'],
        'Tu pedido ya está en camino 🚚',
        `¡El delivery está en camino con tu pedido #${pedidoId}!`
      ).subscribe({
        next: () => console.log('[Push] Enviada a cliente'),
        error: (err) => console.warn('[Push] Error cliente', err),
      });

    } catch (e) {
      console.warn('No se pudo confirmar el retiro', e);
      this.showToast('No se pudo confirmar el retiro.', 'danger');
    }
  }

  // Delivery: marca entregado al cliente (Repartidor -> Entregado)
  async marcarEntregadoPorDelivery(pedidoId: number) {
    if (!this.esDelivery) return;

    try {
      await this.cambiarEstadoPedido(pedidoId, PedidoEstado.Entregado);
      this.actualizarPedidoLocal(pedidoId, { estado: PedidoEstado.Entregado as any });

      const pedido = this.pedidos().find(p => p.id === pedidoId);
      if (pedido?.usuario_id) {
        await lastValueFrom(
          this.push.enviarPushAUsuario(
            pedido.usuario_id,
            'Tu pedido llegó 🚚',
            'Confirmá si recibiste tu pedido correctamente.'
          )
        ).catch(() => {});
      }

      this.showToast('Pedido marcado como ENTREGADO. Esperando confirmación del cliente.', 'success');
    } catch (e) {
      console.warn('No se pudo marcar como entregado', e);
      this.showToast('No se pudo marcar como entregado.', 'danger');
    }
  }

  async confirmarPagoYLiberarMesa(pedidoId: number) {
    this.confirmando.add(pedidoId);
    try {
      console.log('🕓 Iniciando confirmarPagoYLiberarMesa', pedidoId);

      const pedido = this.pedidos().find(p => p.id === pedidoId);
      if (!pedido) { this.showToast('No se encontró el pedido en memoria.', 'danger'); return; }

      const mesaId  = (pedido as any)?.mesa_id ?? null;
      const mesaNum = (pedido as any)?.mesa_numero ?? null;
      const usuarioId = (pedido as any)?.usuario_id ?? null;
      if (!mesaId || !usuarioId) { this.showToast('No se encontró la mesa o el usuario del pedido.', 'danger'); return; }

      console.time('A: generarFactura');
      let numeroFactura: number | null = null;
      let urlFactura: string | null = null;
      try {
        const { numero, url } = await this.facturas.generarFactura(pedidoId);
        numeroFactura = numero; urlFactura = url;
      } catch (e) {
        console.error('[FACTURA] Error al generar/subir:', e);
        this.showToast('No se pudo generar la factura (se continuará con el cierre).', 'danger');
      }
      console.timeEnd('A: generarFactura');

      console.time('B: confirmarPagoYLiberarMesa');
      await this.pedidosSrv.confirmarPagoYLiberarMesa(pedidoId, mesaId);
      console.timeEnd('B: confirmarPagoYLiberarMesa');

      const nroStr = numeroFactura != null ? String(numeroFactura).padStart(8, '0') : '—';
      this.showToast(
        numeroFactura
          ? `Pago confirmado.\nMesa liberada.\nFactura #${nroStr}.\nEnviado al cliente.`
          : 'Pago confirmado.\nMesa liberada.\n(Factura no generada)',
        'success'
      );

      console.time('C: pushDueñoSupervisor');
      const msg = numeroFactura != null
        ? `El mozo confirmó el pago y liberó la mesa ${mesaNum}. Factura #${nroStr}.`
        : `El mozo confirmó el pago y liberó la mesa ${mesaNum}. (Factura no generada)`;
      this.push.enviarPushPorRol(['duenio', 'supervisor'], 'Pago confirmado', msg)
        .subscribe({
          next: () => {
            console.timeEnd('C: pushDueñoSupervisor');
            console.log('Push enviada a due/sup.');
          },
          error: () => {
            console.timeEnd('C: pushDueñoSupervisor');
            this.showToast('Pago OK, pero falló la notificación.', 'danger');
          }
        });

      const rolUsuario = await this.usuariosSrv.obtenerTipoPorId(usuarioId);
      const emailUsuario = await this.usuariosSrv.obtenerMailPorId(usuarioId);
      console.log('Cliente identificado:', { rolUsuario, emailUsuario });

      if (rolUsuario === 'cliente_registrado' && emailUsuario && urlFactura) {
        this.showToast(`Enviando factura a ${emailUsuario}…`, 'info', 2000);

        const asunto = 'Factura de tu pedido - Saosa App';
        const mensajeHTML = `
          <div style="font-family: Verdana, Geneva, Tahoma, sans-serif">
            <p>Hola <b>${pedido?.usuario_nombre ?? ''}</b> 👋</p>
            <p>Adjuntamos la factura correspondiente a tu pedido.</p>
            <p>Gracias por elegir <b style="color:#f48c2b;">Saosa App</b>.</p>
            <img src="https://swquydrhgbqepahokscj.supabase.co/storage/v1/object/public/imagenes_app/logo_transparente.png"
                alt="Saosa App" width="120" style="display:block;margin:16px 0;" />
            <p>Saludos,<br/><b style="color:#f48c2b;">Equipo Saosa</b></p>
          </div>
        `;

        console.time('D: enviarEmailConAdjunto');
        lastValueFrom(
          this.emailService.enviarEmailConAdjunto(emailUsuario, asunto, mensajeHTML, urlFactura)
        ).then(() => {
          console.timeEnd('D: enviarEmailConAdjunto');
          this.showToast(`Factura enviada a ${emailUsuario}`, 'success', 2500);

          console.time('E: pushCliente');
          this.push.enviarPushAUsuario(
            usuarioId,
            'Factura enviada',
            `Ya tenés la factura #${nroStr} en tu correo (${emailUsuario}).`
          ).subscribe({
            next: () => {
              console.timeEnd('E: pushCliente');
              console.log('Push enviada al cliente registrado.');
            },
            error: (err) => {
              console.timeEnd('E: pushCliente');
              console.error('Error al enviar push al cliente:', err);
            },
          });

        }).catch((e) => {
          console.timeEnd('D: enviarEmailConAdjunto');
          console.error('Error enviando mail con adjunto:', e);
          this.showToast(`No se pudo enviar el correo.\nDescargá la factura:\n${urlFactura}`, 'danger', 6000);
        });

      } else if (rolUsuario === 'cliente_anonimo') {
        this.showToast('Enviamos una notificación al cliente con acceso a la factura.', 'info', 2500);

        console.time('F: pushClienteAnonimo');
        if (urlFactura) {
          this.push.enviarPushDescargaFactura(usuarioId, urlFactura).subscribe({
            next: () => {
              console.timeEnd('F: pushClienteAnonimo');
              console.log('Push enviada a cliente anónimo.');
            },
            error: (err) => {
              console.timeEnd('F: pushClienteAnonimo');
              console.error('Error enviando push:', err);
            }
          });
        } else {
          this.push.enviarPushAUsuario(usuarioId, 'Pago confirmado', 'Gracias por usar Saosa App.')
            .subscribe({
              next: () => {
                console.timeEnd('F: pushClienteAnonimo');
                console.log('Push enviada (sin factura).');
              },
              error: (err) => {
                console.timeEnd('F: pushClienteAnonimo');
                console.error('Error enviando push:', err);
              }
            });
        }
      }

      if (urlFactura) console.log('[FACTURA]', { numero: numeroFactura, url: urlFactura });

      // ✅ Optimista: si la pantalla está filtrada por estado, esto
      // sacará el pedido de la lista si ya no coincide.
      this.actualizarPedidoLocal(pedidoId, { estado: PedidoEstado.Finalizado as any });

    } catch (e: any) {
      console.error('[ConfirmarPagoYLiberarMesa] error:', e);
      this.showToast(e?.message ?? 'No se pudo confirmar el pago', 'danger');
    } finally {
      this.confirmando.delete(pedidoId);
      console.log('✅ confirmarPagoYLiberarMesa finalizado');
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
    const filtros = this.filtrosPorRol();
    if (!('soloConMesa' in filtros) && !('soloSinMesa' in filtros)) return;

    // 🔧 Suscribir SIEMPRE con 'todos' para no perder updates cuando cambia el estado.
    this.unsubLista = this.pedidosSrv.subscribePedidosLista(
      'todos',
      (ev) => this.onPedidosRealtime(ev),
      { ...filtros }
    );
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

    const oldEstado = ev.old?.estado ?? ev.row.estado;
    const newEstado = ev.row.estado;

    const oldEntra = entraFiltro(oldEstado);
    const newEntra = entraFiltro(newEstado);

    if (!oldEntra && newEntra) {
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
      if (estaba) {
        lista.splice(idx, 1);
        this.pedidos.set(lista);
        this.total.set(Math.max(0, (this.total() ?? 0) - 1));
      }
      return;
    }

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

  // ====== Toast helpers ======
  private _displayToast(t: ToastData) {
    this.toast.set(t);
    setTimeout(() => {
      this.toast.set(null);
      const next = this._toastQueue.shift();
      if (next) this._displayToast(next);
    }, t.duracion + 200);
  }

  private showToast(
    mensaje: string,
    tipo: 'success' | 'danger' | 'info' = 'info',
    duracion = this.TOAST.normal
  ) {
    const t: ToastData = { id: ++this._toastId, mensaje, tipo, duracion };
    if (this.toast()) this._toastQueue.push(t);
    else this._displayToast(t);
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
      case PedidoEstado.EntregadoARepartidor: return 'medium';
      case PedidoEstado.Repartidor: return 'secondary';
      case PedidoEstado.Entregado: return 'secondary';
      case PedidoEstado.Recibido: return 'light';
      case PedidoEstado.PagoPendiente: return 'warning';
      case PedidoEstado.Finalizado: return 'dark';
      default: return 'medium';
    }
  }

  // ====== NUEVO: abrir/cerrar modal ruta ======
  abrirRuta(p: any) {
    if (!p?.lat || !p?.lng) {
      this.showToast('Este pedido no tiene ubicación del cliente.', 'danger');
      return;
    }
    this.selectedPedido.set(p);
    this.verRutaOpen.set(true);
  }

  cerrarRuta() {
    this.verRutaOpen.set(false);
    this.selectedPedido.set(null);
  }

  // ====== Confirmar pago Delivery ======
  async confirmarPagoDelivery(pedidoId: number) {
    this.confirmando.add(pedidoId);
    try {
      const pedido = this.pedidos().find(p => p.id === pedidoId);
      if (!pedido) { this.showToast('No se encontró el pedido en memoria.', 'danger'); return; }

      const usuarioId = (pedido as any)?.usuario_id ?? null;
      if (!usuarioId) { this.showToast('No se encontró el cliente del pedido.', 'danger'); return; }

      console.time('[Delivery] generarFactura');
      let numeroFactura: number | null = null;
      let urlFactura: string | null = null;
      try {
        const { numero, url } = await this.facturas.generarFactura(pedidoId);
        numeroFactura = numero; urlFactura = url;
      } catch (e) {
        console.error('[FACTURA][Delivery] Error al generar/subir:', e);
        this.showToast('No se pudo generar la factura (se continuará con el cierre).', 'danger');
      }
      console.timeEnd('[Delivery] generarFactura');

      console.time('[Delivery] cambiarEstado a FINALIZADO');
      await this.pedidosSrv.cambiarEstadoPedido(pedidoId, PedidoEstado.Finalizado);
      console.timeEnd('[Delivery] cambiarEstado a FINALIZADO');

      const nroStr = numeroFactura != null ? String(numeroFactura).padStart(8, '0') : '—';
      this.showToast(
        numeroFactura
          ? `Pago confirmado (delivery).\nFactura #${nroStr} enviada.`
          : 'Pago confirmado (delivery).\n(Factura no generada)',
        'success'
      );

      const rolUsuario   = await this.usuariosSrv.obtenerTipoPorId(usuarioId);
      const emailUsuario = await this.usuariosSrv.obtenerMailPorId(usuarioId);
      console.log('[Delivery] Cliente:', { rolUsuario, emailUsuario });

      if (rolUsuario === 'cliente_registrado' && emailUsuario && urlFactura) {
        const asunto = 'Factura de tu pedido - Saosa App';
        const mensajeHTML = `
          <div style="font-family: Verdana, Geneva, Tahoma, sans-serif">
            <p>Hola <b>${pedido.usuario_nombre ?? ''}</b> 👋</p>
            <p>Adjuntamos la factura correspondiente a tu pedido.</p>
            <p>Gracias por elegir <b style="color:#f48c2b;">Saosa App</b>.</p>
            <img src="https://swquydrhgbqepahokscj.supabase.co/storage/v1/object/public/imagenes_app/logo_transparente.png"
                alt="Saosa App" width="120" style="display:block;margin:16px 0;" />
            <p>Saludos,<br/><b style="color:#f48c2b;">Equipo Saosa</b></p>
          </div>
        `;

        console.time('[Delivery] enviarEmailConAdjunto');
        await lastValueFrom(this.emailService.enviarEmailConAdjunto(emailUsuario, asunto, mensajeHTML, urlFactura));
        console.timeEnd('[Delivery] enviarEmailConAdjunto');

        this.showToast(`Factura enviada a ${emailUsuario}`, 'success', 2500);

        this.push.enviarPushAUsuario(
          usuarioId,
          'Factura enviada',
          `Ya tenés la factura #${nroStr} en tu correo (${emailUsuario}).`
        ).subscribe({ error: (err)=>console.warn('[Push cliente] error', err) });

      } else if (rolUsuario === 'cliente_anonimo') {
        if (urlFactura) {
          this.push.enviarPushDescargaFactura(usuarioId, urlFactura).subscribe({
            next: () => console.log('[Push] Link de factura enviado (anónimo)'),
            error: (err) => console.warn('[Push] error envío link factura:', err),
          });
          this.showToast('Enviamos una notificación con acceso a la factura.', 'info', 2500);
        } else {
          this.push.enviarPushAUsuario(usuarioId, 'Pago confirmado', 'Gracias por usar Saosa App.')
            .subscribe({ error: (err)=>console.warn('[Push cliente] error', err) });
        }
      }

      this.push.enviarPushPorRol(
        ['duenio','supervisor'],
        'Pago confirmado (delivery)',
        numeroFactura != null
          ? `Pedido #${pedidoId} finalizado. Factura #${nroStr}.`
          : `Pedido #${pedidoId} finalizado. (Factura no generada)`
      ).subscribe({ error: (err)=>console.warn('[Push due/sup] error', err) });

      // ✅ Optimista
      this.actualizarPedidoLocal(pedidoId, { estado: PedidoEstado.Finalizado as any });

      await this.cargar();

    } catch (e:any) {
      console.error('[ConfirmarPagoDelivery] error:', e);
      this.showToast(e?.message ?? 'No se pudo confirmar el pago del delivery', 'danger');
    } finally {
      this.confirmando.delete(pedidoId);
    }
  }

  // Actualiza un pedido en memoria y lo remueve si ya no entra en el filtro actual
  private actualizarPedidoLocal(pedidoId: number, patch: Partial<Pedido>) {
    const lista = [...this.pedidos()];
    const idx = lista.findIndex(p => p.id === pedidoId);
    if (idx === -1) return;

    const actualizado = { ...lista[idx], ...patch };
    lista[idx] = actualizado;

    const filtro = this.estado();
    const entra = (filtro === 'todos') || (actualizado.estado === filtro);
    this.pedidos.set(entra ? lista : lista.filter(p => p.id !== pedidoId));

    if (!entra) this.total.set(Math.max(0, (this.total() ?? 0) - 1));
  }

  esDuenoOSupervisor(): boolean {
    const rol = this.auth.usuarioActual?.rol as Rol | string | undefined;
    return this.esRol(rol, Rol.Duenio) || this.esRol(rol, Rol.Supervisor);
  }
}
