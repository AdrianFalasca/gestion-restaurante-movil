import { Component, inject, OnInit } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { NavbarComponent } from "src/app/comp-reutilizables/navbar/navbar.component";
import { AuthService } from 'src/app/servicios/auth-service';
import { PedidosService } from 'src/app/servicios/pedidos.service';
import { SaosaHeroComponent } from "src/app/comp-reutilizables/saosa-hero/saosa-hero.component";
import { IonicModule } from "@ionic/angular";
import { ConfirmacionModalComponent } from '../modales/confirmacion-modal/confirmacion-modal.component';
import { ToastComponent } from 'src/app/comp-reutilizables/toast/toast.component';
import { Rol } from 'src/app/enums/enums';
import { SaosaCardComponent } from "src/app/comp-reutilizables/saosa-card/saosa-card.component";


@Component({
  selector: 'app-recepcion-pedidos',
  templateUrl: './recepcion-pedidos.page.html',
  styleUrls: ['./recepcion-pedidos.page.scss'],
  standalone: true,
  imports: [CommonModule, FormsModule, NavbarComponent, SaosaHeroComponent, IonicModule, CommonModule, ConfirmacionModalComponent, ToastComponent, SaosaCardComponent]
})
export class RecepcionPedidosPage implements OnInit {
  auth = inject(AuthService);
  pedidosService = inject(PedidosService);
  listaPendientes: any[] = [];

  // Modal: inicializacion
  tituloModal = '';
  mensajeModal = '';
  // variables que muestra los distintos modales
  mostrarModalOk = false;
  mostrarModalConfirm = false;
  // Toast:
  toasts: { id: number; mensaje: string; tipo: 'success' | 'danger' | 'info'; duracion: number }[] = [];
  private nextId = 0;

  tipoProductos = "";
  mensajeError = "";

  constructor() { }

  ngOnInit() {
    this.traerProductosPendientes();
    console.log("usuario: ", this.auth.usuarioActual);
    if (this.auth.usuarioActual!.rol == Rol.Cocinero) {
      this.tipoProductos = "plato";
      console.log("cocinero");
    } else if (this.auth.usuarioActual!.rol == Rol.Bartender) {
      this.tipoProductos = "bebida";
    } else {
      this.mensajeError = "Solo los cocineros o bartenders pueden recibir pedidos!";
      console.log(this.mensajeError);
    }
  }

  async traerProductosPendientes() {
    const productos = await this.pedidosService.listarProductosPendientes();
    this.listaPendientes = productos;
    console.log("pruductos pendientes: ", productos);
    return productos;
  }

  marcarTodosListos() {
    console.log("listos!");
  }

  // ------------------- MODAL CONFIRMACION ----------------------
  abrirModalConfirm(titulo: string, mensaje: string) {
    this.tituloModal = titulo;
    this.mensajeModal = mensaje;
    this.mostrarModalConfirm = true;
  }

  cerrarModalConfirm(respuesta: boolean) {
    if (respuesta) {
      this.mostrarToast('Pedido listo!', 'success')
      console.log('Pedido listo!: ✅');
      this.marcarTodosListos();
    } else {
      // this.mostrarToast('modal cancelado', 'danger')
      console.log('Modal Confirmacion: ❌');
    }
    this.mostrarModalConfirm = false;
  }

  // ---------------------- TOAST ----------------------
  mostrarToast(mensaje: string, tipo: 'success' | 'danger' | 'info' = 'info') {
    const id = this.nextId++;
    this.toasts.push({ id, mensaje, tipo, duracion: 3000 });

    // limpiar cuando desaparezca
    setTimeout(() => {
      this.toasts = this.toasts.filter(t => t.id !== id);
    }, 3000);
  }
}
