import { Component, OnInit, OnDestroy, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { ActivatedRoute, Router } from '@angular/router';
import {
  IonContent, IonButton, IonCard, IonCardHeader, IonCardTitle, IonCardContent, IonImg,
  IonModal, IonList, IonItem, IonLabel, IonHeader, IonToolbar, IonTitle, IonButtons, IonIcon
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



@Component({
  standalone: true,
  selector: 'app-mesa-cliente',
  imports: [
    CommonModule,
    SaosaSpinnerComponent,
    IonContent, IonButton, IonCard, IonCardHeader, IonCardTitle, IonCardContent, IonImg,
    IonModal, IonList, IonItem, IonLabel, IonHeader, IonToolbar, IonTitle, IonButtons, IonIcon,
    NavbarComponent,
    ToastComponent,
    SaosaHeroComponent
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


  numero = signal<number | null>(null);
  productos = signal<any[]>([]);
  puedeChatear = signal(false);
  cargando = signal(true);

  // Spinner de acción
  private _procesando = signal<boolean>(false);
  isProcesando = () => this._procesando();
  spinnerText = signal<string>('Procesando…');

  // Toast propio
  toastMensaje = signal<string>('');
  toastTipo = signal<'success' | 'danger' | 'info'>('info');
  toastDuracion = signal<number>(3000);
  toastVisible = signal<boolean>(false);
  private toastTimeout?: any;

  // Carrito (modal)
  carritoAbierto = signal<boolean>(false);
  resumenPedido = signal<Array<{ producto_id: number; nombre: string; cantidad: number; precio_unitario: number; total: number }>>([]);
  totalPedido = signal<number>(0);

  ngOnInit() { this.init().catch(console.error); }

  async init() {
    try {
      const n = Number(this.route.snapshot.paramMap.get('numero'));
      if (!n) throw new Error('QR inválido: mesa no detectada');
      this.numero.set(n);

      const data = await this.productosSrv.listarTodosConFotos();
      this.productos.set(data);
    } catch (e: any) {
      console.error(e);
      this.mostrarToast('No se pudo cargar el menú', 'danger', 2200);
    } finally {
      this.cargando.set(false);
    }
  }

  ngOnDestroy() { if (this.toastTimeout) clearTimeout(this.toastTimeout); }

  // Auth helpers
  estaLogueado(): boolean { return !!this.auth?.usuarioActual?.id; }
  private getUsuarioIdOrThrow(): number {
    const id = Number(this.auth?.usuarioActual?.id);
    if (!Number.isFinite(id)) throw new Error('Tenés que iniciar sesión para realizar pedidos.');
    return id;
  }

  // Toast helpers
  private mostrarToast(msg: string, tipo: 'success' | 'danger' | 'info' = 'info', dur = 3000) {
    if (this.toastTimeout) clearTimeout(this.toastTimeout);
    this.toastMensaje.set(msg);
    this.toastTipo.set(tipo);
    this.toastDuracion.set(dur);
    this.toastVisible.set(true);
    this.toastTimeout = setTimeout(() => this.toastVisible.set(false), dur + 100);
  }

  // -------- Acciones (agregar/quitar) --------
  async agregarProducto(p: any, spinnerMsg: string = '') {
    if (this.isProcesando()) return;
    try {
      const mesaNumero = this.numero();
      if (!mesaNumero) throw new Error('Mesa no detectada');
      const usuarioId = this.getUsuarioIdOrThrow();

      this.spinnerText.set(spinnerMsg);
      this._procesando.set(true);

      const pedido = await this.pedidosSrv.getOrCreatePedidoPendiente({ mesaNumero, usuarioId });
      const precioActual = await this.productosSrv.obtenerPrecioActual(p.id);

      await this.pedidosSrv.agregarItemConsolidando({
        pedidoId: pedido.id, productoId: p.id, cantidad: 1, precioUnitario: precioActual
      });

      this.mostrarToast(`✅ ${p.nombre} agregado al pedido`, 'success', 1600);

      if (this.carritoAbierto()) await this.cargarResumenCarrito(pedido.id);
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

      this.spinnerText.set(spinnerMsg);
      this._procesando.set(true);

      const pedido = await this.pedidosSrv.obtenerPedidoPendientePorMesaNumero(mesaNumero, usuarioId);
      if (!pedido) throw new Error('No hay un pedido pendiente para esta mesa.');

      await this.pedidosSrv.quitarUnaUnidadDeProducto(pedido.id, p.id);

      this.mostrarToast(`➖ Quitaste 1 ${p.nombre} del pedido`, 'info', 1600);

      if (this.carritoAbierto()) await this.cargarResumenCarrito(pedido.id);
    } catch (e: any) {
      this.mostrarToast(e?.message || 'No se pudo quitar el producto', 'danger', 2200);
    } finally {
      this._procesando.set(false);
      this.spinnerText.set('');
    }
  }

  // -------- Carrito (modal) --------
  async abrirCarrito() {
    try {
      const mesaNumero = this.numero();
      if (!mesaNumero) throw new Error('Mesa no detectada');
      const usuarioId = this.getUsuarioIdOrThrow();

      const pedido = await this.pedidosSrv.obtenerPedidoPendientePorMesaNumero(mesaNumero, usuarioId);
      if (!pedido) {
        this.mostrarToast('No tenés ítems en tu pedido todavía.', 'info', 1500);
        return;
      }
      await this.cargarResumenCarrito(pedido.id);
      this.carritoAbierto.set(true);
    } catch (e:any) {
      this.mostrarToast(e?.message || 'No se pudo abrir el carrito', 'danger', 2000);
    }
  }

  cerrarCarrito() { this.carritoAbierto.set(false); }

  private async cargarResumenCarrito(pedidoId: number) {
    const resumen = await this.pedidosSrv.listarResumenPedido(pedidoId);
    this.resumenPedido.set(resumen);
    const total = resumen.reduce((acc, r) => acc + Number(r.total || 0), 0);
    this.totalPedido.set(total);
  }

  irAlChat() {
    const n = this.numero();
    if (!n) return;
    this.router.navigate(['/chat/mesa', n]);
  }

async confirmarPedido() {
  if (this.isProcesando()) return;

  try {
    // 1) Validaciones básicas
    if (!this.estaLogueado()) {
      throw new Error('Tenés que iniciar sesión.');
    }

    const mesaNumero = this.numero();
    if (!mesaNumero) throw new Error('Mesa no detectada');

    if (!this.resumenPedido().length || this.totalPedido() <= 0) {
      throw new Error('Tu pedido está vacío.');
    }

    const usuarioId = this.getUsuarioIdOrThrow();

    // 2) Pedido pendiente actual
    const pedido = await this.pedidosSrv.obtenerPedidoPendientePorMesaNumero(mesaNumero, usuarioId);
    if (!pedido) throw new Error('No hay un pedido pendiente para confirmar.');

    // 3) UI: spinner y bloqueo
    this.spinnerText.set('Enviando pedido…');
    this._procesando.set(true);

    // 4) Cambiar estado a "solicitado"
    await this.pedidosSrv.cambiarEstadoPedido(pedido.id, PedidoEstado.Solicitado);

    // 5) PUSH al mozo (no bloquea el flujo de usuario)
    this.pushService
      .enviarPushPorRol(
        ['mozo'],
        ' 🍲 Pedido solicitado!',
        `Mesa ${mesaNumero}`
        // `Mesa ${mesaNumero} · Total $${this.totalPedido()}`
      )
      .subscribe({
        next: (res) => console.log('[Push] mozo OK:', res),
        error: (err) => console.error('[Push] mozo ERROR:', err),
      });

    // Si preferís deep link a una vista del staff, usá:
    // this.pushService.enviarPushPorRolConLink(
    //   ['mozo'],
    //   'Pedido solicitado',
    //   `Mesa ${mesaNumero} · Total $${this.totalPedido()}`,
    //   `/staff/pedidos/${pedido.id}`
    // ).subscribe();

    // 6) Feedback + cerrar modal + limpiar resumen local
    this.mostrarToast('✅ Pedido enviado. ¡En breve lo preparamos!', 'success', 1800);
    this.carritoAbierto.set(false);
    this.resumenPedido.set([]);
    this.totalPedido.set(0);

  } catch (e: any) {
    this.mostrarToast(e?.message || 'No se pudo confirmar el pedido', 'danger', 2200);
  } finally {
    this._procesando.set(false);
    this.spinnerText.set('');
  }
}




}
