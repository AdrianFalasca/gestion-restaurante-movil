import { Component, inject, OnInit } from '@angular/core';
import { CommonModule, TitleCasePipe } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { NavbarComponent } from "src/app/comp-reutilizables/navbar/navbar.component";
import { AuthService } from 'src/app/servicios/auth-service';
import { PedidosService } from 'src/app/servicios/pedidos.service';
import { SaosaHeroComponent } from "src/app/comp-reutilizables/saosa-hero/saosa-hero.component";
import { IonicModule } from "@ionic/angular";
import { ConfirmacionModalComponent } from '../modales/confirmacion-modal/confirmacion-modal.component';
import { ToastComponent } from 'src/app/comp-reutilizables/toast/toast.component';
import { EstadoItem, PedidoEstado, Rol } from 'src/app/enums/enums';
import { Pedido, PedidoDetalle, Producto } from 'src/app/interfaces/interfaces';
import { PedidoDetalleService } from 'src/app/servicios/pedido-detalle.service';
import { ProductoService } from 'src/app/servicios/producto-service';
import { MesaRow, MesasService } from 'src/app/servicios/mesas-service';
import { PushService } from 'src/app/servicios/push-service';
import { UsuarioService } from 'src/app/servicios/usuario-service';

@Component({
  selector: 'app-recepcion-pedidos',
  templateUrl: './recepcion-pedidos.page.html',
  styleUrls: ['./recepcion-pedidos.page.scss'],
  standalone: true,
  imports: [CommonModule, FormsModule, NavbarComponent, SaosaHeroComponent,
    IonicModule, CommonModule, ConfirmacionModalComponent, ToastComponent, TitleCasePipe]
})
export class RecepcionPedidosPage implements OnInit {
  auth = inject(AuthService);
  pedidosService = inject(PedidosService);
  pedidoDetalleService = inject(PedidoDetalleService);
  productoService = inject(ProductoService);
  mesaService = inject(MesasService);
  pushService = inject(PushService);
  usuarioService = inject(UsuarioService); // 👈 NUEVO

  contadorPedidoDetalle = 0;

  pedidosConfirmados: Pedido[] = [];
  pedidoDetallesNoCancelados: PedidoDetalle[] = [];
  productos: Producto[] = [];

  // (Deprecated: ya no se usan, pero se mantienen para no romper otras refs)
  pedidosFiltradosSector: Pedido[] = [];
  pedidoDetallesFiltradosSector: PedidoDetalle[] = [];
  productosFiltradosSector: Producto[] = [];

  readonly detalleEstadoCancelado: EstadoItem = "cancelado";
  readonly detalleEstadoPendiente: EstadoItem = "pendiente";
  readonly detalleEstadoPreparacion: EstadoItem = "en_preparacion";
  readonly detalleEstadoListo: EstadoItem = "listo";

  mesas: MesaRow[] = [];

  // Modal: inicializacion
  tituloModal = '';
  mensajeModal = '';
  mostrarModalOk = false;
  mostrarModalConfirm = false;

  // Toast:
  toasts: { id: number; mensaje: string; tipo: 'success' | 'danger' | 'info'; duracion: number }[] = [];
  private nextId = 0;

  filtroTipoProducto = "";
  mensajeError = "";
  detalleAModificar: PedidoDetalle | null = null;
  nuevoEstadoDetalle: EstadoItem | null = null;
  anteriorEstadoDetalle: EstadoItem | null = null;

  /** Cache de clientes por id (para Delivery): id -> "Nombre Apellido" o mail */
  private usuariosPorId = new Map<string, string>(); // 👈 NUEVO

  constructor() { }

  ngOnInit() {
    console.log("usuario: ", this.auth.usuarioActual);
    if (this.auth.usuarioActual!.rol == Rol.Cocinero) {
      this.filtroTipoProducto = "plato";
      console.log("cocinero");
    } else if (this.auth.usuarioActual!.rol == Rol.Bartender) {
      this.filtroTipoProducto = "bebida";
    } else {
      this.filtroTipoProducto = "";
      this.mensajeError = "Solo los cocineros o bartenders pueden recibir pedidos!";
      console.log(this.mensajeError);
    }
    this.traerDatos();
  }

  // =================== GETTERS REACTIVOS (usan estado actual) ===================

  get getProductosFiltradosSector(): Producto[] {
    return this.productos.filter(p => p.tipo == this.filtroTipoProducto) as Producto[];
  }

  get getIdProductosFiltradosSegunSector(): number[] {
    return this.getProductosFiltradosSector.map(p => p.id) as number[];
  }

  /** Filtra detalles: sin cancelados, sin listos (ocultamos), y del sector */
  get getPedidosDetalleConProductosFiltradosSector(): PedidoDetalle[] {
    return this.pedidoDetallesNoCancelados.filter(p =>
      p.estado !== this.detalleEstadoCancelado &&
      p.estado !== this.detalleEstadoListo && // 👈 oculta los “listo”
      this.getIdProductosFiltradosSegunSector.includes(p.producto_id)
    ) as PedidoDetalle[];
  }

  get getIdpedidosFiltradosSector(): number[] {
    return this.getPedidosDetalleConProductosFiltradosSector.map(p => p.pedido_id) as number[];
  }

  /** Filtra pedidos que (aún) tienen algún detalle no cancelado y no listo del sector */
  get getPedidosFiltradosSector(): Pedido[] {
    return this.pedidosConfirmados.filter(p => this.getIdpedidosFiltradosSector.includes(p.id)) as Pedido[];
  }

  // ============================================================================

  marcarTodosListos(id_detalle_pedido: number) {
    console.log("listo! ", id_detalle_pedido);
  }

  // ------------------- MODAL CONFIRMACION ----------------------
  abrirModalConfirm(titulo: string, mensaje: string, pedidoDetalleAlter: PedidoDetalle, nuevoEstadoDetalle: EstadoItem) {
    this.tituloModal = titulo;
    this.mensajeModal = mensaje;
    this.mostrarModalConfirm = true;
    this.detalleAModificar = pedidoDetalleAlter;
    this.anteriorEstadoDetalle = this.detalleAModificar.estado;
    this.nuevoEstadoDetalle = nuevoEstadoDetalle;
  }

  cerrarModalConfirm(respuesta: boolean) {
    if (respuesta) {
      this.detalleAModificar!.estado = this.nuevoEstadoDetalle!;
      this.pedidoDetalleService.modificarPedidoDetalle(this.detalleAModificar!).then(({ error }) => {
        if (!error) {
          if (this.detalleAModificar?.estado == this.detalleEstadoPreparacion) {
            this.mostrarToast('Pedido en preparación!', 'success');
          } else if (this.detalleAModificar?.estado == this.detalleEstadoListo) {
            this.mostrarToast('Pedido listo!', 'success');
          } else {
            this.mostrarToast('Pedido modificado!', 'success');
          }

          // si se puso un ítem en preparación, marcar el pedido en preparación
          if (this.nuevoEstadoDetalle === 'en_preparacion') {
            this.pedidosService.cambiarEstadoPedido(
              this.detalleAModificar!.pedido_id,
              PedidoEstado.EnPreparacion
            );
          }

          // si quedó en “listo” actualizar y chequear si el pedido completo quedó listo
          if (this.nuevoEstadoDetalle == "listo") {
            this.pedidosService.verificarPedidoCompleto(this.detalleAModificar!.pedido_id);

            this.pedidoDetalleService.consultarSiDetallesListosPedidoId(this.detalleAModificar!.pedido_id).then(({ data, error }) => {
              if (!error && data) {
                if (data.length > 0) {
                  this.consultarTodosListos(this.detalleAModificar!).then((respuesta) => {
                    if (respuesta) {
                      const pedidoModificar = this.pedidosConfirmados.find(d => d.id == this.detalleAModificar!.pedido_id)! as Pedido;
                      pedidoModificar.estado = PedidoEstado.Listo;
                      this.pedidosService.modificarPedido(pedidoModificar);
                      this.enviarNotiMozo(this.detalleAModificar!.pedido_id);
                      console.log("LISTOS");
                    } else {
                      console.log("no todos los pedidos están listos");
                    }
                  });
                }
              }
            });
          }
        } else {
          this.detalleAModificar!.estado = this.anteriorEstadoDetalle!;
          this.mostrarToast('error, no se pudo modificar estado del pedido!', 'danger')
        }
      });
    } else {
      console.log('Modal Confirmacion: ❌');
    }
    this.mostrarModalConfirm = false;
  }

  async traerDatos() {
    this.pedidosConfirmados = ((await this.pedidosService.traerPedidos()) as Pedido[])
      .filter((p => p.estado == PedidoEstado.Confirmado || p.estado == PedidoEstado.EnPreparacion));

    this.pedidoDetallesNoCancelados = ((await this.pedidoDetalleService.traerPedidoDetalle()) as PedidoDetalle[])
      .filter((p => p.estado != "cancelado"));

    this.productos = await this.productoService.traerProductos();
    this.mesas = await this.mesaService.listarMesas();
    console.log("mesas ", this.mesas);

    // 👇 NUEVO: pre-cargar nombres de clientes para pedidos Delivery
    await this.cargarNombresClientesDelivery(this.pedidosConfirmados);

    // ✅ Ya no seteamos caches locales; todo sale de los getters reactivos
    // this.productosFiltradosSector = this.getProductosFiltradosSector;
    // this.pedidoDetallesFiltradosSector = this.getPedidosDetalleConProductosFiltradosSector;
    // this.pedidosFiltradosSector = this.getPedidosFiltradosSector;

    console.log("pedidos (confirmados/en prep)", this.pedidosConfirmados);
  }

  async consultarTodosListos(detallePedido: PedidoDetalle): Promise<boolean> {
    let retorno = false;
    await this.pedidoDetalleService.consultarSiDetallesListosPedidoId(detallePedido.pedido_id).then(({ data, error }) => {
      if (!error && data && data.length > 0) {
        const detallesNoCancelados = (data.filter((p => p.estado != "cancelado"))) as PedidoDetalle[];
        const todosDetallesListos = detallesNoCancelados.every(p => p.estado == "listo");
        if (todosDetallesListos) retorno = true;
      }
    });
    return retorno;
  }

  // ---------------------- PUSH para mozo : Pedido Listo ----------------------
  enviarNotiMozo(idPedido: number) {
    this.pushService.enviarPushPorRol(['mozo'], 'PEDIDO LISTOS', `Pedido ID ${idPedido} listo!`)
      .subscribe({
        next: (res) => {
          console.log('Push mozo:', res);
        },
        error: (err) => {
          console.error('Error push mozo:', err);
          this.mostrarToast('Error push mozo', 'danger');
        }
      });
  }

  buscarMesa(mesaId?: number | null) {
    if (!mesaId) return null;
    return this.mesas.find(m => m.id === mesaId) as MesaRow | null;
  }

  // ---------------------- TOAST ----------------------
  mostrarToast(mensaje: string, tipo: 'success' | 'danger' | 'info' = 'info') {
    const id = this.nextId++;
    this.toasts.push({ id, mensaje, tipo, duracion: 3000 });
    setTimeout(() => {
      this.toasts = this.toasts.filter(t => t.id !== id);
    }, 3000);
  }

  // ======================= NUEVO: helpers Delivery =======================

  /** Devuelve el nombre del cliente (o mail) para un pedido delivery */
  nombreClienteDe(pedido: Pedido): string | null {
    const uid: string | null =
      (pedido as any)?.usuario_id ?? (pedido as any)?.cliente_id ?? null;

    if (uid && this.usuariosPorId.has(uid)) {
      return this.usuariosPorId.get(uid)!;
    }

    const mail = (pedido as any)?.cliente_email ?? (pedido as any)?.usuario_mail ?? null;
    return mail ?? null;
  }

  /** Precarga en batch los nombres para los pedidos delivery (sin mesa) */
  private async cargarNombresClientesDelivery(pedidos: Pedido[]) {
    const ids = Array.from(
      new Set(
        pedidos
          .filter(p => !p.mesa_id) // delivery
          .map(p => (p as any)?.usuario_id ?? (p as any)?.cliente_id)
          .filter(Boolean)
          .map(String)
      )
    );

    if (!ids.length) return;

    try {
      const usuarios = await this.usuarioService.traerUsuariosPorIds(ids);
      for (const u of usuarios) {
        const nombre = [u.nombre].filter(Boolean).join(' ').trim();
        this.usuariosPorId.set(u.id, nombre || (u.email ?? u.id));
      }
    } catch (err) {
      console.warn('No pude precargar nombres de clientes delivery:', err);
    }
  }
}
