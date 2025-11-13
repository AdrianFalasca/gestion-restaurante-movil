import { Component, OnInit, OnDestroy, inject, signal, NgZone, ViewChild, ElementRef, ViewChildren, QueryList } from '@angular/core';
import { CommonModule } from '@angular/common';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import {
  IonContent, IonButton, IonCard, IonCardHeader, IonCardTitle, IonCardContent, IonImg,
  IonModal, IonList, IonItem, IonLabel, IonHeader, IonToolbar, IonTitle, IonButtons, IonBadge,
  IonFab, IonFabButton, IonGrid, IonRow, IonCol
} from '@ionic/angular/standalone';

import { ProductoService } from 'src/app/servicios/producto-service';
import { MesasService } from 'src/app/servicios/mesas-service';
import { PedidosService } from 'src/app/servicios/pedidos.service';
import { AuthService } from 'src/app/servicios/auth-service';

import { SaosaSpinnerComponent } from '../saosa-spinner/saosa-spinner.component';
import { NavbarComponent } from "src/app/comp-reutilizables/navbar/navbar.component";
import { ToastComponent } from "src/app/comp-reutilizables/toast/toast.component";
import { SaosaHeroComponent } from "src/app/comp-reutilizables/saosa-hero/saosa-hero.component";

import { PushService } from 'src/app/servicios/push-service';
import { PedidoEstado } from 'src/app/enums/enums';
import { Pedido } from 'src/app/interfaces/interfaces';
import { AcelerometroService } from 'src/app/servicios/acelerometro-service';
import { Motion } from '@capacitor/motion';
import { ToastService } from 'src/app/servicios/toast-service';


@Component({
  standalone: true,
  selector: 'app-mesa-cliente',
  imports: [IonCol, IonRow, IonGrid,
    CommonModule,
    SaosaSpinnerComponent,
    IonContent, IonButton, IonCard, IonCardHeader, IonCardTitle, IonCardContent, IonImg,
    IonModal, IonList, IonItem, IonLabel, IonHeader, IonToolbar, IonTitle, IonButtons, IonBadge,
    IonFab, IonFabButton,
    NavbarComponent,
    ToastComponent,
    SaosaHeroComponent,
  ],
  templateUrl: './mesa-cliente.page.html',
  styleUrls: ['./mesa-cliente.page.scss']
})
export class MesaClientePage implements OnInit, OnDestroy {
  private route = inject(ActivatedRoute);
  private router = inject(Router);
  private productosSrv = inject(ProductoService);
  private mesasSrv = inject(MesasService);
  private pedidosSrv = inject(PedidosService);
  private auth = inject(AuthService);
  private pushService = inject(PushService);
  private zone = inject(NgZone);

  private toastService = inject(ToastService);

  PedidoEstado = PedidoEstado;

  numero = signal<number | null>(null);
  productos = signal<any[]>([]);
  cargando = signal(true);

  // Estado de pedido en el modal / header
  pedidoActual = signal<Pedido | null>(null);

  // Bloqueo de edición cuando hay pedido enviado/confirmado
  edicionBloqueada = signal<boolean>(false);

  // Spinner de acción
  private _procesando = signal<boolean>(false);
  isProcesando = () => this._procesando();
  spinnerText = signal<string>('Procesando…');

  // Toast
  toastMensaje = signal<string>('');
  toastTipo = signal<'success' | 'danger' | 'info'>('info');
  toastDuracion = signal<number>(3000);
  toastVisible = signal<boolean>(false);
  private toastTimeout?: any;

  // Carrito (modal)
  carritoAbierto = signal<boolean>(false);
  resumenPedido = signal<Array<{ producto_id: number; nombre: string; cantidad: number; precio_unitario: number; total: number }>>([]);

  // Totales
  totalPedido = signal<number>(0);      // compat: subtotal “crudo” (sin descuento)
  subtotal = signal<number>(0);         // subtotal explícito
  descuentoPct = signal<number>(0);     // 0, 10, 15, 20 (puede venir 10.00, etc.)
  descuentoMonto = signal<number>(0);
  totalConDescuento = signal<number>(0);
  esperaPedido = signal<number>(0);


  // 🔴 Realtime unsubscribe
  private unsubscribePedido?: () => void;

  // FAB “Tu Pedido” al scrollear
  showFab = signal<boolean>(false);

  // === Cantidades por producto (para mostrar/ocultar "Quitar") ===
  cantidades = signal<Record<number, number>>({});

  // === Flag para abrir carrito al entrar con ?carrito=1 ===
  private openCartOnInit = false;

  lastShakeTime = 0;
  shakeCount = 0;
  private delay = 1000; //
  now = Date.now();
  private lastChangeTime = 0;

  productoIndex = 0;
  fotoIndex = 0;
  movimientoHistorial: ('izq' | 'der')[] = [];
  bloqueado = false; // evita que los gestos se repitan demasiado rápido


  @ViewChild(IonContent) content!: IonContent;
  @ViewChild('grid', { static: false }) gridRef!: ElementRef<HTMLDivElement>;
  @ViewChildren('fotosContainer') fotosContainers!: QueryList<ElementRef<HTMLDivElement>>;


  async ngOnInit() {
    this.init().catch(console.error);
    await Motion.addListener('accel', (event) => {
      const x = event.acceleration?.x ?? 0;
      const y = event.acceleration?.y ?? 0;
      const z = event.acceleration?.z ?? 0;
      this.detectarMovimiento(x, y, z);
    });
    // Motion.addListener('accel', event => this.handleMotion(event.acceleration));
  }

  detectarMovimiento(x: number, y: number, z: number) {
    if (this.bloqueado) return;
    const UMBRAL = 5;
    this.detectarRepetidos(x);
    if (Math.abs(x) < UMBRAL && Math.abs(y) < UMBRAL) return;

    if (x > UMBRAL) this.cambiarFoto('anterior');
    if (x < -UMBRAL) this.cambiarFoto('siguiente');
    // if (z < -UMBRAL) this.productoAnterior();
    // if (z > UMBRAL) this.siguienteProducto();
    if (y < -UMBRAL) this.siguienteProducto();
    if (y > UMBRAL) this.productoAnterior();

  }

  async siguienteProducto() {
    if (this.productoIndex < this.productos().length - 1) {
      this.productoIndex++;
      this.fotoIndex = 0;
      this.scrollToProducto();
      this.bloqueado = true;
      setTimeout(() => (this.bloqueado = false), 1000);

    }
  }

  async productoAnterior() {
    if (this.productoIndex > 0) {
      this.productoIndex--;
      this.fotoIndex = 0;
      this.scrollToProducto();
      this.bloqueado = true;
      setTimeout(() => (this.bloqueado = false), 1000);
    }
  }

  async scrollToProducto() {
    const grid = this.gridRef?.nativeElement;
    if (!grid) return;

    const card = document.getElementById('producto-' + this.productoIndex);
    if (!card) return;

    const y = card.offsetTop;
    grid.scrollTo({ top: y, behavior: 'smooth' });
  }

  cambiarFoto(direccion: 'siguiente' | 'anterior') {
    const containers = this.fotosContainers?.toArray();
    const container = containers?.[this.productoIndex]?.nativeElement;
    if (!container) return;

    const width = container.clientWidth;

    if (direccion === 'siguiente') {
      container.scrollBy({ left: width, behavior: 'smooth' });
      this.bloqueado = true;
      setTimeout(() => (this.bloqueado = false), 1000);
    } else {
      container.scrollBy({ left: -width, behavior: 'smooth' });
      this.bloqueado = true;
      setTimeout(() => (this.bloqueado = false), 1000);
    }
    // this.toastService.runToast("Foto " + direccion + " prod " + this.productoIndex);
  }

  detectarRepetidos(x: number) {
    const UMBRAL = 5;
    if (x > UMBRAL) this.movimientoHistorial.push('der');
    else if (x < -UMBRAL) this.movimientoHistorial.push('izq');

    if (this.movimientoHistorial.length > 6) this.movimientoHistorial.shift();

    if (this.movimientoHistorial.slice(-4).join('') === 'derizqderizq') {
      this.irAlPrincipio();
      // this.toastService.runToast("detectarRepetidos");
    }
  }

  async irAlPrincipio() {
    this.productoIndex = 0;
    this.fotoIndex = 0;
    await this.scrollToProducto();
    this.movimientoHistorial = [];
  }

  getCantidad(p: any): number {
    return this.cantidades()[p.id] ?? 0;
  }

  private setCantidad(productoId: number, cant: number) {
    const map = { ...this.cantidades() };
    if (cant <= 0) {
      delete map[productoId];
    } else {
      map[productoId] = cant;
    }
    this.cantidades.set(map);
  }

  // Sincroniza cantidades desde el pedido actual (si hay)
  private async syncCantidadesDesdePedido(pedidoId: number) {
    try {
      const resumen = await this.pedidosSrv.listarResumenPedido(pedidoId);
      const map: Record<number, number> = {};
      for (const r of resumen) {
        map[r.producto_id] = Number(r.cantidad) || 0;
      }
      this.cantidades.set(map);
    } catch (e) {
      console.warn('No se pudieron sincronizar cantidades', e);
    }
  }

  // ✅ onScroll solo maneja FAB (sin snap manual)
  // onScroll(ev: any) {
  //   const y = ev?.detail?.scrollTop ?? 0;
  //   this.showFab.set(y > 240);
  // }



  ngOnDestroy() {
    if (this.toastTimeout) clearTimeout(this.toastTimeout);
    if (this.unsubscribePedido) this.unsubscribePedido();

    // Motion.removeAllListeners();
  }

  async init() {
    try {
      const n = Number(this.route.snapshot.paramMap.get('numero'));
      if (!n) throw new Error('QR inválido: mesa no detectada');
      this.numero.set(n);

      // lee el query param ?carrito=1 para abrir el modal al entrar
      this.openCartOnInit = this.route.snapshot.queryParamMap.get('carrito') === '1';

      const data = await this.productosSrv.listarTodosConFotos();
      this.productos.set(data);

      // Chequeo inicial de bloqueo (si ya hay pedido enviado/confirmado)
      await this.actualizarPedidoYBloqueo();

      // 👉 Si hay pedido actual, mostrar total y espera
      const pedido = this.pedidoActual();
      if (pedido?.id) {
        await this.cargarResumenCarrito(pedido.id);
      }

      // si vino con carrito=1 y hay pedido, abrir el modal
      if (this.openCartOnInit) {
        await this.abrirCarrito();
      }
    } catch (e: any) {
      console.error(e);
      this.mostrarToast('No se pudo cargar el menú', 'danger', 2200);
    } finally {
      this.cargando.set(false);
    }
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

  // ¿Es editable? (solo Pendiente o Rechazado)
  private esEditable(estado?: PedidoEstado | string | null): boolean {
    return estado === PedidoEstado.Pendiente || estado === PedidoEstado.Rechazado;
  }

  // 🔴 Maneja suscripción realtime al pedido actual
  private watchPedido(ped: { id: number } | null) {
    if (this.unsubscribePedido) {
      this.unsubscribePedido();
      this.unsubscribePedido = undefined;
    }
    if (!ped?.id) return;

    this.unsubscribePedido = this.pedidosSrv.subscribePedido(ped.id, (nuevo) => {
      this.zone.run(async () => {
        const prev = this.pedidoActual();
        this.pedidoActual.set(nuevo);
        this.edicionBloqueada.set(!(nuevo.estado === PedidoEstado.Pendiente || nuevo.estado === PedidoEstado.Rechazado));

        // Sincronizar cantidades cuando cambia el pedido
        if (nuevo?.id) {
          await this.syncCantidadesDesdePedido(nuevo.id);
        }

        if (prev?.estado !== PedidoEstado.Listo && nuevo.estado === PedidoEstado.Listo) {
          this.mostrarToast('✅ ¡Tu pedido está listo! El mozo se acercará a tu mesa.', 'success', 2200);
        }
        if (prev?.estado !== PedidoEstado.EnPreparacion && nuevo.estado === PedidoEstado.EnPreparacion) {
          this.mostrarToast('👩‍🍳 Tu pedido está en preparación', 'info', 2000);
        }

        if (this.carritoAbierto() && nuevo?.id) {
          await this.cargarResumenCarrito(nuevo.id);
        }
      });
    });
  }

  // Obtiene el último pedido del usuario en esta mesa y setea bloqueo
  private async actualizarPedidoYBloqueo(): Promise<void> {
    const mesaNumero = this.numero();
    if (!mesaNumero) return;
    const usuarioId = this.getUsuarioIdOrThrow();

    const editable = await this.pedidosSrv.obtenerPedidoVisibleParaCliente(mesaNumero, usuarioId);
    if (editable) {
      this.pedidoActual.set(editable);
      this.edicionBloqueada.set(!this.esEditable(editable.estado));
      this.watchPedido(editable);
      if (editable.id) await this.syncCantidadesDesdePedido(editable.id);
      return;
    }

    const todos = await this.pedidosSrv.traerPedidos();
    const mesaId = await this.pedidosSrv.getMesaIdPorNumero(mesaNumero);
    const ultimo = (todos as any[] || [])
      .filter(p => p.mesa_id === mesaId && p.usuario_id === usuarioId)
      .sort((a, b) => new Date(b.fecha_hora).getTime() - new Date(a.fecha_hora).getTime())[0];

    if (ultimo) {
      this.pedidoActual.set(ultimo as Pedido);
      this.edicionBloqueada.set(!this.esEditable(ultimo.estado));
      this.watchPedido(ultimo as Pedido);
      if ((ultimo as Pedido).id) await this.syncCantidadesDesdePedido((ultimo as Pedido).id);
    } else {
      this.pedidoActual.set(null);
      this.edicionBloqueada.set(false);
      this.watchPedido(null);
      this.cantidades.set({});
    }
  }

  // ===== Acciones (agregar/quitar) =====
  async agregarProducto(p: any, spinnerMsg: string = '') {
    if (this.isProcesando()) return;
    try {
      const mesaNumero = this.numero();
      if (!mesaNumero) throw new Error('Mesa no detectada');
      const usuarioId = this.getUsuarioIdOrThrow();

      await this.actualizarPedidoYBloqueo();

      if (this.edicionBloqueada()) {
        this.mostrarToast('Ya enviaste un pedido. Esperá la respuesta del mozo 🙏', 'info', 2200);
        return;
      }

      this.spinnerText.set(spinnerMsg);
      this._procesando.set(true);

      const pedido = this.pedidoActual() ??
        await this.pedidosSrv.getOrCreatePedidoPendiente({ mesaNumero, usuarioId });

      this.pedidoActual.set(pedido);
      this.watchPedido(pedido);

      const precioActual = await this.productosSrv.obtenerPrecioActual(p.id);
      await this.pedidosSrv.agregarItemConsolidando({
        pedidoId: pedido.id, productoId: p.id, cantidad: 1, precioUnitario: precioActual
      });

      // Actualizo contador local
      this.setCantidad(p.id, this.getCantidad(p) + 1);

      this.mostrarToast(`✅ ${p.nombre} agregado al pedido`, 'success', 1600);
      await this.cargarResumenCarrito(pedido.id);
    } catch (e: any) {
      console.error(e);
      this.mostrarToast(e?.message || 'No se pudo agregar el producto', 'danger', 2200);
    } finally {
      this._procesando.set(false);
      this.spinnerText.set('');
    }
  }

  async quitarProducto(p: any, spinnerMsg: string = '') {
    if (this.isProcesando()) return;
    try {
      const mesaNumero = this.numero();
      if (!mesaNumero) throw new Error('Mesa no detectada');
      const usuarioId = this.getUsuarioIdOrThrow();

      await this.actualizarPedidoYBloqueo();

      if (this.edicionBloqueada()) {
        this.mostrarToast('Tu pedido ya fue enviado. Esperá la respuesta del mozo 🙏', 'info', 2200);
        return;
      }

      const pedido = this.pedidoActual();
      if (!pedido) throw new Error('No hay un pedido pendiente para esta mesa.');

      this.spinnerText.set(spinnerMsg);
      this._procesando.set(true);

      await this.pedidosSrv.quitarUnaUnidadDeProducto(pedido.id, p.id);

      // Actualizo contador local
      this.setCantidad(p.id, Math.max(0, this.getCantidad(p) - 1));

      this.mostrarToast(`➖ Quitaste 1 ${p.nombre} del pedido`, 'info', 1600);
      await this.cargarResumenCarrito(pedido.id);

      this.watchPedido(pedido);
    } catch (e: any) {
      this.mostrarToast(e?.message || 'No se pudo quitar el producto', 'danger', 2200);
    } finally {
      this._procesando.set(false);
      this.spinnerText.set('');
    }
  }

  // ===== Carrito (modal) =====
  async abrirCarrito() {
    try {
      const mesaNumero = this.numero();
      if (!mesaNumero) throw new Error('Mesa no detectada');
      this.getUsuarioIdOrThrow();

      await this.actualizarPedidoYBloqueo();

      const pedido = this.pedidoActual();
      if (!pedido) {
        this.mostrarToast('No tenés ítems en tu pedido todavía.', 'info', 1500);
        return;
      }

      this.watchPedido(pedido);
      await this.cargarResumenCarrito(pedido.id);
      this.carritoAbierto.set(true);
    } catch (e: any) {
      this.mostrarToast(e?.message || 'No se pudo abrir el carrito', 'danger', 2000);
    }
  }

  cerrarCarrito() { this.carritoAbierto.set(false); }

  private async cargarResumenCarrito(pedidoId: number) {
    const resumen = await this.pedidosSrv.listarResumenPedido(pedidoId);
    this.resumenPedido.set(resumen);
    const subtotal = resumen.reduce((acc, r) => acc + Number(r.total || 0), 0);
    this.subtotal.set(+subtotal.toFixed(2));

    // % de descuento desde el pedido actual (puede venir como 10, 10.00, null)
    const pctRaw = Number(this.pedidoActual()?.descuento ?? 0);
    const pct = Number.isFinite(pctRaw) ? pctRaw : 0;
    this.descuentoPct.set(+pct.toFixed(2));

    const descMonto = +(subtotal * (pct / 100)).toFixed(2);
    this.descuentoMonto.set(descMonto);

    const totalCd = +(subtotal - descMonto).toFixed(2);
    this.totalConDescuento.set(totalCd);

    // Compat: tu código existente usa totalPedido como total “crudo”
    this.totalPedido.set(subtotal);

    // Calcular tiempo de espera máximo
    const productos = this.productos();
    const tiempos: number[] = [];

    for (const r of resumen) {
      const prod = productos.find(p => p.id === r.producto_id);
      if (prod && prod.tiempo_prep_min) {
        tiempos.push(Number(prod.tiempo_prep_min));
      }
    }

    const maxTiempo = tiempos.length ? Math.max(...tiempos) : 0;
    this.esperaPedido.set(maxTiempo);
  }

  async confirmarPedido() {
    if (this.isProcesando()) return;

    try {
      if (!this.estaLogueado()) throw new Error('Tenés que iniciar sesión.');
      const mesaNumero = this.numero();
      if (!mesaNumero) throw new Error('Mesa no detectada');
      if (!this.resumenPedido().length || this.totalPedido() <= 0) {
        throw new Error('Tu pedido está vacío.');
      }

      await this.actualizarPedidoYBloqueo();
      if (this.edicionBloqueada()) {
        this.mostrarToast('Tu pedido ya fue enviado.', 'info', 2000);
        return;
      }

      const ped = this.pedidoActual();
      if (!ped?.id) throw new Error('No hay un pedido listo para enviar.');

      this.spinnerText.set('');
      this._procesando.set(true);

      await this.pedidosSrv.cambiarEstadoPedido(ped.id, PedidoEstado.Solicitado);

      this.pushService
        .enviarPushPorRol(['mozo'], ' 🍲 Pedido solicitado!', `Mesa ${mesaNumero}`)
        .subscribe({
          next: (res) => console.log('[Push] mozo OK]:', res),
          error: (err) => console.error('[Push] mozo ERROR]:', err),
        });

      this.mostrarToast('✅ Pedido enviado. ¡En breve lo preparamos!', 'success', 1800);
      this.carritoAbierto.set(false);
      this.resumenPedido.set([]);
      this.totalPedido.set(0);
      this.subtotal.set(0);
      this.descuentoPct.set(0);
      this.descuentoMonto.set(0);
      // this.totalConDescuento.set(0);

      this.pedidoActual.set({ ...ped, estado: PedidoEstado.Solicitado });
      this.edicionBloqueada.set(true);

      this.watchPedido(ped);
    } catch (e: any) {
      this.mostrarToast(e?.message || 'No se pudo confirmar el pedido', 'danger', 2200);
    } finally {
      this._procesando.set(false);
      this.spinnerText.set('');
    }
  }

  // confirmar recepción del cliente
  async confirmarRecepcion() {
    if (this.isProcesando()) return;
    try {
      this.spinnerText.set('');
      this._procesando.set(true);

      const ped = this.pedidoActual();
      if (!ped?.id) throw new Error('No hay pedido para confirmar.');

      await this.pedidosSrv.confirmarRecepcionCliente(ped.id);

      this.pedidoActual.set({ ...ped, estado: PedidoEstado.Recibido });
      this.carritoAbierto.set(false);
      this.mostrarToast('¡Gracias! Confirmaste la recepción.', 'success', 1800);

      this.router.navigate(['/home'], { replaceUrl: true });
    } catch (e: any) {
      this.mostrarToast(e?.message ?? 'No se pudo confirmar', 'danger', 1800);
    } finally {
      this._procesando.set(false);
      this.spinnerText.set('');
    }
  }


  // vista post-entrega
  mostrarVistaPostEntrega(): boolean {
    const p = this.pedidoActual();
    return !!(p && p.estado === PedidoEstado.Entregado && (p as any).cliente_recibio);
  }

}
