import { Component, OnInit, OnDestroy, inject, signal, NgZone, AfterViewInit } from '@angular/core';
import { CommonModule } from '@angular/common';
import { Router, ActivatedRoute } from '@angular/router';
import {
  IonContent, IonButton, IonCard, IonCardHeader, IonCardTitle, IonCardContent, IonImg,
  IonModal, IonList, IonItem, IonLabel, IonHeader, IonToolbar, IonTitle, IonButtons, IonBadge,
  IonGrid, IonRow, IonCol, IonSelect, IonSelectOption
} from '@ionic/angular/standalone';

import { ProductoService } from 'src/app/servicios/producto-service';
import { PedidosService } from 'src/app/servicios/pedidos.service';
import { AuthService } from 'src/app/servicios/auth-service';

import { SaosaSpinnerComponent } from '../saosa-spinner/saosa-spinner.component';
import { NavbarComponent } from 'src/app/comp-reutilizables/navbar/navbar.component';
import { ToastComponent } from 'src/app/comp-reutilizables/toast/toast.component';
import { SaosaHeroComponent } from 'src/app/comp-reutilizables/saosa-hero/saosa-hero.component';

import { PushService } from 'src/app/servicios/push-service';
import { PedidoEstado } from 'src/app/enums/enums';
import { Pedido } from 'src/app/interfaces/interfaces';

import { RouteMapComponent } from 'src/app/comp-reutilizables/route-map/route-map.component';
import { ORIGEN_LOCAL } from 'src/app/config/origen';

type PedidoConTipo = Pedido & { tipo_pedido?: 'salon' | 'delivery' | null };

// ===== Helpers OSRM =====
type OSRMRouteResponse = {
  code: string;
  routes: Array<{ distance: number; duration: number }>;
};

function haversineM(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const R = 6371000;
  const toRad = (d: number) => d * Math.PI / 180;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a = Math.sin(dLat/2)**2 +
            Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon/2)**2;
  return 2 * R * Math.asin(Math.sqrt(a));
}

@Component({
  standalone: true,
  selector: 'app-delivery-cliente',
  imports: [
    IonCol, IonRow, IonGrid,
    CommonModule,
    SaosaSpinnerComponent,
    IonContent, IonButton, IonCard, IonCardHeader, IonCardTitle, IonCardContent, IonImg,
    IonModal, IonList, IonItem, IonLabel, IonHeader, IonToolbar, IonTitle, IonButtons, IonBadge,
    IonSelect, IonSelectOption,
    NavbarComponent,
    ToastComponent,
    SaosaHeroComponent,
    RouteMapComponent,
  ],
  templateUrl: './delivery-cliente.page.html',
  styleUrls: ['./delivery-cliente.page.scss'],
})
export class DeliveryClientePage implements OnInit, OnDestroy, AfterViewInit {

  // Services
  private router       = inject(Router);
  private route        = inject(ActivatedRoute);
  private productosSrv = inject(ProductoService);
  private pedidosSrv   = inject(PedidosService);
  private auth         = inject(AuthService);
  private pushService  = inject(PushService);
  private zone         = inject(NgZone);

  PedidoEstado = PedidoEstado;

  // Productos / loading
  productos = signal<any[]>([]);
  cargando  = signal(true);

  // Estado de pedido en el modal / header
  pedidoActual = signal<Pedido | null>(null);

  // Bloqueo de edición cuando hay pedido enviado/confirmado
  edicionBloqueada = signal<boolean>(false);

  // Spinner de acción
  private _procesando = signal<boolean>(false);
  isProcesando = () => this._procesando();
  spinnerText  = signal<string>('Procesando…');

  // Toast
  toastMensaje = signal<string>('');
  toastTipo    = signal<'success' | 'danger' | 'info'>('info');
  toastDuracion= signal<number>(3000);
  toastVisible = signal<boolean>(false);
  private toastTimeout?: any;

  // Carrito (modal)
  carritoAbierto = signal<boolean>(false);
  resumenPedido  = signal<Array<{ producto_id: number; nombre: string; cantidad: number; precio_unitario: number; total: number }>>([]);

  // Totales
  totalPedido        = signal<number>(0);
  subtotal           = signal<number>(0);
  descuentoPct       = signal<number>(0);
  descuentoMonto     = signal<number>(0);
  totalConDescuento  = signal<number>(0);
  esperaPedido       = signal<number>(0); // minutos de preparación (cocina)

  // === ETA de envío (OSRM)
  envioETAmin = signal<number | null>(null);  // minutos de envío
  envioDistKm = signal<number | null>(null);  // distancia en km

  // helper para no repetir en el HTML
  esperaTotal = () =>
    this.ubicacionValida()
      ? (this.esperaPedido() + (this.envioETAmin() ?? 0))
      : this.esperaPedido();

  // Realtime unsubscribe
  private unsubscribePedido?: () => void;

  // FAB “Tu Pedido” al scrollear
  showFab = signal<boolean>(false);

  // Cantidades por producto
  cantidades = signal<Record<number, number>>({});

  // Dirección
  direccionTexto = signal<string>('');
  lat            = signal<number | null>(null);
  lng            = signal<number | null>(null);

  // === Vista de ruta dentro del modal
  viendoRuta = signal<boolean>(false);
  ORIGEN_LOCAL = ORIGEN_LOCAL;

  // === Vista de pago
  pagoAbierto = signal<boolean>(false);
  propinaPct  = signal<number>(0);
  abrirPago()  { this.pagoAbierto.set(true); this.carritoAbierto.set(true); }
  cerrarPago() { this.pagoAbierto.set(false); }
  totalConPropina(): number {
    const base = this.totalConDescuento();
    const p = Math.max(0, Number(this.propinaPct()) || 0);
    return +(base * (1 + p / 100)).toFixed(2);
  }
  async pagarAhora() {
    const ped = this.pedidoActual();
    if (!ped?.id) return;
    try {
      // Guardar propina (si tu servicio lo soporta)
      const montoPropina = +(this.totalConDescuento() * (Number(this.propinaPct()) || 0) / 100).toFixed(2);
      try { await (this.pedidosSrv as any).establecerPropina?.(ped.id, montoPropina); } catch {}
      await this.pedirCuenta();               // cambia a PagoPendiente y notifica
      this.pagoAbierto.set(false);
    } catch {}
  }

  verRuta() {
    if (this.ubicacionValida()) this.viendoRuta.set(true);
    else this.mostrarToast('Elegí tu ubicación para ver la ruta.', 'info', 2200);
  }
  cerrarRuta() { this.viendoRuta.set(false); }

  ngAfterViewInit(): void {
    if (this.openCartOnArrival) {
      setTimeout(() => this.carritoAbierto.set(true), 0);
    }
  }

  // Flag: abrir modal si venimos desde /mapa-elegir
  private openCartOnArrival = this.hasOpenCartIntent();

  private hasOpenCartIntent(): boolean {
    const byState =
      !!(window.history?.state &&
        ((window.history.state as any).openCart === true ||
         (window.history.state as any).openCart === 1 ||
         (window.history.state as any).openCart === '1'));

    const byNav =
      !!this.router.getCurrentNavigation()?.extras?.state?.['openCart'];

    const byQuery =
      this.route.snapshot.queryParamMap.has('openCart');

    return byState || byNav || byQuery;
  }

  // Helper para abrir modal de forma segura
  private openCartSafelyOnce() {
    if (!this.openCartOnArrival) return;
    this.openCartOnArrival = false;

    const pedId = this.pedidoActual()?.id;
    if (pedId) {
      this.cargarResumenCarrito(pedId).finally(() => {
        setTimeout(() => this.carritoAbierto.set(true), 0);
      });
    } else {
      setTimeout(() => this.carritoAbierto.set(true), 0);
    }
  }

  ubicacionValida(): boolean {
    const latOk = this.lat() !== null && this.lng() !== null;
    const dirOk = !!(this.direccionTexto() && this.direccionTexto().trim().length > 0);
    return latOk && dirOk;
  }

  mostrarVistaPostEntrega(): boolean {
    const estado = this.pedidoActual()?.estado;

    // ⚠️ Si vengo con ?pago=1 en la URL, no mostrar la vista de agradecimiento
    const forzarPago = this.route.snapshot.queryParamMap.get('pago') === '1';
    if (forzarPago) return false;

    return estado === PedidoEstado.Recibido;
  }


  ngOnInit() {
    this.init().catch(console.error);

    // 🔍 query params: abrir carrito / abrir pago
    this.route.queryParamMap.subscribe(async pm => {
      if (pm.has('openCart') && !this.carritoAbierto()) {
        this.openCartOnArrival = true;
        this.openCartSafelyOnce();
      }
      if (pm.get('pago') === '1') {
        const ped = this.pedidoActual();
        if (ped?.id && ped.estado === PedidoEstado.Recibido) {
          if (!this.carritoAbierto()) await this.abrirCarrito();
          setTimeout(() => this.abrirPago(), 150);
        }
      }
    });
  }

  ngOnDestroy() {
    if (this.toastTimeout) clearTimeout(this.toastTimeout);
    if (this.unsubscribePedido) this.unsubscribePedido();
  }

  // ===== Scroll handler (solo FAB) =====
  onScroll(ev: any) {
    const y = ev?.detail?.scrollTop ?? 0;
    this.showFab.set(y > 240);
  }

  // ===== Helpers =====
  estaLogueado(): boolean { return !!this.auth?.usuarioActual?.id; }
  private getUsuarioIdOrThrow(): number {
    const id = Number(this.auth?.usuarioActual?.id);
    if (!Number.isFinite(id)) throw new Error('Tenés que iniciar sesión para realizar pedidos.');
    return id;
  }
  private mostrarToast(msg: string, tipo: 'success' | 'danger' | 'info' = 'info', dur = 3000) {
    if (this.toastTimeout) clearTimeout(this.toastTimeout);
    this.toastMensaje.set(msg);
    this.toastTipo.set(tipo);
    this.toastDuracion.set(dur);
    this.toastVisible.set(true);
    this.toastTimeout = setTimeout(() => this.toastVisible.set(false), dur + 100);
  }
  private esEditable(estado?: PedidoEstado | string | null): boolean {
    return estado === PedidoEstado.Pendiente || estado === PedidoEstado.Rechazado;
  }
  getCantidad(p: any): number {
    return this.cantidades()[p.id] ?? 0;
  }
  private setCantidad(productoId: number, cant: number) {
    const map = { ...this.cantidades() };
    if (cant <= 0) { delete map[productoId]; } else { map[productoId] = cant; }
    this.cantidades.set(map);
  }

  // ===== Init =====
  async init() {
    try {
      const data = await this.productosSrv.listarTodosConFotos();
      this.productos.set(data);

      const usuarioId = Number(this.auth?.usuarioActual?.id);
      if (!Number.isFinite(usuarioId)) {
        this.edicionBloqueada.set(true);
        this.mostrarToast('Iniciá sesión para realizar pedidos a domicilio.', 'info', 2200);
        return;
      }

      // 1) SI YA HAY DELIVERY EN CURSO → usarlo (NO crear otro)
      let pedido = await this.pedidosSrv.obtenerUltimoDeliveryNoFinalizado(usuarioId);

      // 2) Si no hay ninguno en curso, recién ahí intento reusar/crear PENDIENTE
      if (!pedido) {
        pedido = await this.pedidosSrv.getOrCreatePedidoDeliveryPendiente({
          usuarioId,
          direccion_texto: this.direccionTexto() || null,
          lat: this.lat(),
          lng: this.lng(),
          notas_cliente: null,
        });
      }

      this.pedidoActual.set(pedido);
      this.edicionBloqueada.set(!this.esEditable(pedido?.estado));
      this.watchPedido(pedido);

      // dirección si ya existía
      this.direccionTexto.set((pedido as any)?.direccion_texto ?? this.direccionTexto());
      this.lat.set((pedido as any)?.lat ?? this.lat());
      this.lng.set((pedido as any)?.lng ?? this.lng());

      // ✅ ETA envío
      this.recalcularEnvioETA();

      if (pedido?.id) {
        await this.cargarResumenCarrito(pedido.id);
      }

      this.openCartSafelyOnce();
    } catch (e: any) {
      console.error(e);
      this.mostrarToast('No se pudo cargar el menú', 'danger', 2200);
    } finally {
      this.cargando.set(false);
    }
  }

  // ===== Realtime =====
  private watchPedido(ped: { id: number } | null) {
    if (this.unsubscribePedido) { this.unsubscribePedido(); this.unsubscribePedido = undefined; }
    if (!ped?.id) return;

    this.unsubscribePedido = this.pedidosSrv.subscribePedido(ped.id, (nuevo) => {
      this.zone.run(async () => {
        const prev = this.pedidoActual();
        this.pedidoActual.set(nuevo);
        this.edicionBloqueada.set(!(nuevo.estado === PedidoEstado.Pendiente || nuevo.estado === PedidoEstado.Rechazado));

        this.direccionTexto.set((nuevo as any)?.direccion_texto ?? this.direccionTexto());
        this.lat.set((nuevo as any)?.lat ?? this.lat());
        this.lng.set((nuevo as any)?.lng ?? this.lng());

        // 👉 recalcular por cambio de ubicación
        this.recalcularEnvioETA();

        if (nuevo?.id) await this.syncCantidadesDesdePedido(nuevo.id);

        if (prev?.estado !== PedidoEstado.EnPreparacion && nuevo.estado === PedidoEstado.EnPreparacion) {
          this.mostrarToast('👩‍🍳 Tu pedido está en preparación', 'info', 2000);
        }
        if (prev?.estado !== PedidoEstado.Listo && nuevo.estado === PedidoEstado.Listo) {
          this.mostrarToast('✅ ¡Tu pedido está listo!', 'success', 2200);
        }

        if (this.carritoAbierto() && nuevo?.id) {
          await this.cargarResumenCarrito(nuevo.id);
        }

        // 👉 Refuerzo
        if (this.openCartOnArrival && !this.carritoAbierto()) {
          setTimeout(() => this.carritoAbierto.set(true), 0);
          this.openCartOnArrival = false;
        }
      });
    });
  }

  // ===== Actualizar pedido =====
  private async actualizarPedidoYBloqueo(): Promise<void> {
    const usuarioId = this.getUsuarioIdOrThrow();

    const editable = await this.pedidosSrv.obtenerPedidoVisibleDelivery(usuarioId);
    if (editable) {
      this.pedidoActual.set(editable);
      this.edicionBloqueada.set(!this.esEditable(editable.estado));
      this.watchPedido(editable);

      this.direccionTexto.set((editable as any)?.direccion_texto ?? this.direccionTexto());
      this.lat.set((editable as any)?.lat ?? this.lat());
      this.lng.set((editable as any)?.lng ?? this.lng());

      // 👉 recalcular por cambio de ubicación
      this.recalcularEnvioETA();

      if (editable.id) await this.syncCantidadesDesdePedido(editable.id);

      this.openCartSafelyOnce();
      return;
    }

    const todos = await this.pedidosSrv.traerPedidos();
    const ultimo = (todos as PedidoConTipo[] || [])
      .filter(p =>
        p.usuario_id === usuarioId &&
        p.mesa_id === null &&
        p.tipo_pedido === 'delivery'
      )
      .sort((a, b) => new Date(b.fecha_hora).getTime() - new Date(a.fecha_hora).getTime())[0];

    if (ultimo) {
      this.pedidoActual.set(ultimo as Pedido);
      this.edicionBloqueada.set(!this.esEditable(ultimo.estado));
      this.watchPedido(ultimo as Pedido);

      this.direccionTexto.set((ultimo as any)?.direccion_texto ?? this.direccionTexto());
      this.lat.set((ultimo as any)?.lat ?? this.lat());
      this.lng.set((ultimo as any)?.lng ?? this.lng());

      // 👉 recalcular por cambio de ubicación
      this.recalcularEnvioETA();

      if ((ultimo as Pedido).id) await this.syncCantidadesDesdePedido((ultimo as Pedido).id);
    } else {
      this.pedidoActual.set(null);
      this.edicionBloqueada.set(false);
      this.watchPedido(null);
      this.cantidades.set({});
    }
  }

  // ===== Cantidades =====
  private async syncCantidadesDesdePedido(pedidoId: number) {
    try {
      const resumen = await this.pedidosSrv.listarResumenPedido(pedidoId);
      const map: Record<number, number> = {};
      for (const r of resumen) map[r.producto_id] = Number(r.cantidad) || 0;
      this.cantidades.set(map);
    } catch (e) {
      console.warn('No se pudieron sincronizar cantidades', e);
    }
  }

  // ===== Agregar/quitar =====
  async agregarProducto(p: any) {
    if (this.isProcesando()) return;
    try {
      const usuarioId = this.getUsuarioIdOrThrow();
      await this.actualizarPedidoYBloqueo();

      if (this.edicionBloqueada()) {
        this.mostrarToast('Ya enviaste un pedido.', 'info', 2000);
        return;
      }

      this._procesando.set(true);

      const pedido = this.pedidoActual() ?? await this.pedidosSrv.getOrCreatePedidoDeliveryPendiente({
        usuarioId,
        direccion_texto: this.direccionTexto() || null,
        lat: this.lat(),
        lng: this.lng(),
        notas_cliente: null,
      });

      this.pedidoActual.set(pedido);
      this.watchPedido(pedido);

      const precioActual = await this.productosSrv.obtenerPrecioActual(p.id);
      await this.pedidosSrv.agregarItemConsolidando({
        pedidoId: pedido.id, productoId: p.id, cantidad: 1, precioUnitario: precioActual
      });

      this.setCantidad(p.id, this.getCantidad(p) + 1);
      this.mostrarToast(`✅ ${p.nombre} agregado`, 'success', 1600);
      await this.cargarResumenCarrito(pedido.id);
    } finally {
      this._procesando.set(false);
    }
  }

  async quitarProducto(p: any) {
    if (this.isProcesando()) return;
    try {
      const pedido = this.pedidoActual();
      if (!pedido) throw new Error('No hay pedido pendiente.');

      this._procesando.set(true);
      await this.pedidosSrv.quitarUnaUnidadDeProducto(pedido.id, p.id);

      this.setCantidad(p.id, Math.max(0, this.getCantidad(p) - 1));
      this.mostrarToast(`➖ Quitaste 1 ${p.nombre}`, 'info', 1600);
      await this.cargarResumenCarrito(pedido.id);
    } finally {
      this._procesando.set(false);
    }
  }

  // ===== Carrito =====
  async abrirCarrito() {
    await this.actualizarPedidoYBloqueo();
    const pedido = this.pedidoActual();
    if (!pedido) { this.mostrarToast('No tenés ítems todavía.', 'info'); return; }
    await this.cargarResumenCarrito(pedido.id);
    this.viendoRuta.set(false);               // aseguramos vista detalle
    this.carritoAbierto.set(true);
  }
  cerrarCarrito() { this.carritoAbierto.set(false); }

  private async cargarResumenCarrito(pedidoId: number) {
    const resumen = await this.pedidosSrv.listarResumenPedido(pedidoId);
    this.resumenPedido.set(resumen);

    // ===== Totales de $ =====
    const subtotal = resumen.reduce((a, r) => a + Number(r.total || 0), 0);
    this.subtotal.set(subtotal);
    const pct  = Number(this.pedidoActual()?.descuento ?? 0);
    const desc = +(subtotal * (pct / 100)).toFixed(2);
    this.descuentoPct.set(pct);
    this.descuentoMonto.set(desc);
    this.totalConDescuento.set(subtotal - desc);
    this.totalPedido.set(subtotal);

    // ===== Estimación de espera (minutos, cocina) =====
    try {
      const productos = this.productos(); // ya cargados en init()
      const tiempos = new Map<number, number>(
        productos.map(p => [Number(p.id), Number(p.tiempo_prep_min) || 0])
      );

      let totalMin = 0;   // suma ponderada por cantidad
      let maxMin   = 0;   // plato más lento
      let totalQty = 0;

      for (const it of resumen) {
        const qty = Number(it.cantidad) || 0;
        const t   = tiempos.get(Number(it.producto_id)) ?? 0;
        totalMin += t * qty;
        maxMin    = Math.max(maxMin, t);
        totalQty += qty;
      }

      // Heurística simple: cocina en paralelo (~2 estaciones)
      let estimada = 0;
      if (totalQty > 0) {
        const factorParalelo = 2;
        estimada = Math.max(Math.ceil(totalMin / factorParalelo), maxMin);
        if (!isFinite(estimada) || estimada <= 0) estimada = 10;
      }

      this.esperaPedido.set(estimada);
    } catch {
      this.esperaPedido.set(resumen.length ? 15 : 0);
    }
  }

  // ===== Confirmaciones =====
  async confirmarPedido() {
    if (this.isProcesando()) return;
    const ped = this.pedidoActual();
    if (!ped?.id) return;

    if (!this.ubicacionValida()) {
      this.mostrarToast('Indicá tu ubicación para la entrega (📍 botón de mapa).', 'danger', 2600);
      this.carritoAbierto.set(true);
      return;
    }

    this._procesando.set(true);
    try {
      const veniaRechazado = ped.estado === PedidoEstado.Rechazado;

      await this.pedidosSrv.cambiarEstadoPedido(ped.id, PedidoEstado.Solicitado);

      const titulo = veniaRechazado ? 'Pedido delivery reenviado' : 'Nuevo pedido delivery';
      const clienteNombre = this.auth.usuarioActual?.nombre ?? '';
      const clienteApellido = this.auth.usuarioActual?.apellido ?? '';
      const clienteLabel = `${clienteNombre} ${clienteApellido}`.trim();
      const dir = this.direccionTexto() || '—';
      const eta = this.envioETAmin(); // puede ser null
      const body =
        `Pedido #${ped.id} de ${clienteLabel || 'Cliente'}.\n` +
        `Dirección: ${dir}.\n` +
        (eta != null ? `ETA envío aprox: ${eta} min.` : 'ETA envío no disponible.');

      this.pushService.enviarPushPorRol(['duenio', 'supervisor'], titulo, body).subscribe();

      this.mostrarToast('✅ Pedido enviado. Te avisamos cuando lo confirmen.', 'success');
      this.carritoAbierto.set(false);
    } catch (e) {
      console.error(e);
      this.mostrarToast('No se pudo enviar el pedido.', 'danger');
    } finally {
      this._procesando.set(false);
    }
  }

  async confirmarRecepcion() {
    const ped = this.pedidoActual();
    if (!ped?.id) return;

    try {
      await this.pedidosSrv.cambiarEstadoPedido(ped.id, PedidoEstado.Recibido);
      this.mostrarToast('¡Gracias! Confirmaste la recepción del pedido.', 'success', 2500);
      this.pushService.enviarPushPorRol(['duenio', 'supervisor'], 'Pedido recibido', `El cliente confirmó la recepción del pedido #${ped.id}.`).subscribe();
      this.router.navigate(['/home'], { replaceUrl: true });
    } catch (e) {
      console.error(e);
      this.mostrarToast('No se pudo confirmar la recepción.', 'danger', 2500);
    }
  }

  abrirMapa() {
    this.carritoAbierto.set(false);
    setTimeout(() => {
      this.pedidosSrv.setCurrentPedidoId(this.pedidoActual()?.id ?? null);
      this.router.navigate(['/mapa-elegir'], {
        state: { pedidoId: this.pedidoActual()?.id ?? null },
        queryParams: { openCart: 1 }
      });
    }, 300);
  }

  async pedirCuenta() {
    const ped = this.pedidoActual();
    if (!ped?.id) return;

    this._procesando.set(true);
    try {
      await this.pedidosSrv.cambiarEstadoPedido(ped.id, PedidoEstado.PagoPendiente);
      this.mostrarToast('💳 Tu pedido pasó a pago pendiente. En breve te contactarán.', 'info');
      this.pushService.enviarPushPorRol(['duenio', 'supervisor'], 'Pago pendiente', `El cliente ${this.auth.usuarioActual?.nombre ?? ''} confirmó recepción y pidió la cuenta (Pedido #${ped.id}).`).subscribe();
      this.router.navigate(['/home'], { replaceUrl: true });
    } catch (err) {
      console.error(err);
      this.mostrarToast('No se pudo pedir la cuenta.', 'danger');
    } finally {
      this._procesando.set(false);
    }
  }

  // ===== Cálculo de ETA de envío (OSRM) =====
  private async recalcularEnvioETA() {
    if (!this.ubicacionValida()) {
      this.envioETAmin.set(null);
      this.envioDistKm.set(null);
      return;
    }

    const oLat = this.ORIGEN_LOCAL.lat;
    const oLng = this.ORIGEN_LOCAL.lng;
    const dLat = this.lat()!;
    const dLng = this.lng()!;

    const url = `https://router.project-osrm.org/route/v1/driving/${oLng},${oLat};${dLng},${dLat}?overview=false`;

    try {
      const resp = await fetch(url);
      if (!resp.ok) throw new Error('OSRM no disponible');
      const data = await resp.json() as OSRMRouteResponse;
      const r = data?.routes?.[0];
      if (!r) throw new Error('Sin rutas');

      this.envioDistKm.set(r.distance / 1000);
      this.envioETAmin.set(Math.ceil(r.duration / 60));
    } catch {
      const dM = haversineM(oLat, oLng, dLat, dLng);
      this.envioDistKm.set(dM / 1000);
      const kmh = 25; // urbano promedio
      this.envioETAmin.set(Math.max(5, Math.ceil((dM/1000) / kmh * 60)));
    }
  }


  esRecibido(): boolean {
    return this.pedidoActual()?.estado === PedidoEstado.Recibido;
  }
}
