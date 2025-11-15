import { Component, inject, OnInit, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { UsuarioService } from 'src/app/servicios/usuario-service';
import { Usuario } from 'src/app/interfaces/interfaces';
import { NavbarComponent } from '../../comp-reutilizables/navbar/navbar.component';
import { IonicModule } from '@ionic/angular';
import { ConfirmacionModalComponent } from '../modales/confirmacion-modal/confirmacion-modal.component';
import { ToastComponent } from '../../comp-reutilizables/toast/toast.component';
import { EmailService } from 'src/app/servicios/email-service';
import {UpperCasePipe } from '@angular/common';

@Component({
  selector: 'app-aprobacion-clientes',
  templateUrl: './aprobacion-clientes.page.html',
  styleUrls: ['./aprobacion-clientes.page.scss'],
  standalone: true,
  imports: [NavbarComponent, IonicModule, FormsModule, ConfirmacionModalComponent, ToastComponent, UpperCasePipe]
})
export class AprobacionClientesPage implements OnInit {
  us = inject(UsuarioService);
  clientes: Usuario[] = [];
  fotoDefault = "assets/imgs/userAnon.png";
  clienteActivo = false;
  proximoEstado = false;
  clienteSeleccionadoCopia: Usuario | null = null;
  clienteSeleccionadoEnMemoria: Usuario | null = null;
  isProcesando = signal(false);
  filtro: string = 'pending';

  mesas = [
  { nombre: 'Mesa 1', pedido: 'Pizza y gaseosa' },
  { nombre: 'Mesa 2', pedido: 'Hamburguesa y papas' },
  { nombre: 'Mesa 3', pedido: 'Milanesa con puré' },
  { nombre: 'Mesa 4', pedido: 'Empanadas' },
];

  toasts: { id: number; mensaje: string; tipo: 'success' | 'danger' | 'info'; duracion: number }[] = [];
  private nextId = 0;

  miTituloModal = '';
  miMensajeModal = '';
  mostrarModalConfirm = false;

  nuevoClienteRegistrado: boolean = false;

  emailAsunto: string = "saosaApp";
  emailMensaje: string = "Mail enviado desde saosaApp";

  constructor(private emailService: EmailService) { }

  ngOnInit() {
    this.traerClientes();
  }

  setAprobado(clienteSeleccionado: Usuario, aprobado: boolean, cuentaNueva: boolean = false) {
    this.abrirModalConfirm(`${aprobado ? "Aprobar" : "Desaprobar"}`, `¿Desea ${aprobado ? "Aprobar" : "Desaprobar"} al cliente ${clienteSeleccionado.nombre + " " + clienteSeleccionado.apellido} ?`)
    this.proximoEstado = aprobado;
    // clienteSeleccionado.aprobado = valor;
    this.clienteSeleccionadoCopia = { ...clienteSeleccionado };
    this.clienteSeleccionadoCopia.aprobado = this.proximoEstado;
    this.clienteSeleccionadoEnMemoria = clienteSeleccionado;
    this.nuevoClienteRegistrado = cuentaNueva;
  }

  cambiarEstadoAprobacion(cliente: Usuario, nuevoEstadoAprobacion: boolean, nuevoClienteRegistrado: boolean) {
    cliente.aprobado = nuevoEstadoAprobacion;
    const estadoActivoAnterior = cliente.activo;
    cliente.activo = true;
    console.log(`Cliente ${cliente.nombre} aprobado:`, cliente.aprobado);
    this.isProcesando.set(true);
    try {
      this.us.modificarUsuario(cliente).then(({ data, error, count, status, statusText }) => {
        console.log("data: ", data, error, count, status, statusText);

        setTimeout(() => {
          if (error == null) {
            this.clienteSeleccionadoEnMemoria!.aprobado = nuevoEstadoAprobacion;
            this.clienteSeleccionadoEnMemoria!.activo = cliente.activo;
            this.mostrarToast(`Se ${nuevoEstadoAprobacion ? "aprobó" : "desaprobó"} al cliente ${cliente.nombre + " " + cliente.apellido}`, 'success');
            if (nuevoClienteRegistrado) {
              this.enviarMail(cliente.mail!, "Cambio de estado de cuenta cliente", `Su cuenta ha sido ${nuevoEstadoAprobacion ? "aprobada" : "rechazada"}`);
            }
          } else {
            this.mostrarToast(`Error, no se pudo ${nuevoEstadoAprobacion ? "aprobar" : "desaprobar"} al cliente ${cliente.nombre + " " + cliente.apellido}`, 'danger');
          }
          this.isProcesando.set(false);
        }, 500);
      })
    } finally {
      console.log(`Cliente ${cliente.nombre} aprobado:`, cliente.aprobado);
    }
  }

  verDetalle(cliente: Usuario) {
    // console.log('Cliente seleccionado:', cliente);
  }

  traerClientes() {
    this.us.traerClientes().then(({ data, error }) => {
      if (data?.length! > 0) {
        this.clientes = data as Usuario[];
        console.log(data);
        console.log("clientes: ", this.clientes);
      }
    });
  }

  onFiltroChange(event: any) {
    this.filtro = event.detail.value;
  }

  setFiltro(valor: string) {
    this.filtro = valor;
    // this.onFiltroChange(valor); // llama a tu función de filtrado
  }

  get clientesFiltrados() {
    switch (this.filtro) {
      case 'approved':
        return this.clientes.filter(c => c.aprobado && c.activo);
      case 'rejected':
        return this.clientes.filter(c => !c.aprobado && c.activo);
      default:
        return this.clientes.filter(c => !c.activo);
    }
  }

  probarSpinner() {
    this.isProcesando.set(true);
    setTimeout(() => this.isProcesando.set(false), 1500);
  }

  // MODAL CONFIRMACION
  abrirModalConfirm(titulo: string, mensaje: string) {
    this.miTituloModal = titulo;
    this.miMensajeModal = mensaje;
    this.mostrarModalConfirm = true;
  }

  cerrarModalConfirm(respuesta: boolean) {
    if (respuesta) {
      this.cambiarEstadoAprobacion(this.clienteSeleccionadoCopia!, this.proximoEstado, this.nuevoClienteRegistrado); // tu función de actualización
      // this.mostrarToast('modal confirmado', 'success');
    } else {
      // this.mostrarToast('accion cancelada', 'info');
    }
    this.mostrarModalConfirm = false;
  }

  // TOAST
  mostrarToast(mensaje: string, tipo: 'success' | 'danger' | 'info' = 'info') {
    const id = this.nextId++;
    this.toasts.push({ id, mensaje, tipo, duracion: 5000 });

    // limpiar cuando desaparezca
    setTimeout(() => {
      this.toasts = this.toasts.filter(t => t.id !== id);
    }, 3000);
  }

  // ---------------------- EMAIL ----------------------
enviarMail(emailDestinatario: string, emailAsunto: string, emailMensaje: string) {
  let nombreTitleCase = `${this.clienteSeleccionadoEnMemoria?.nombre} ${this.clienteSeleccionadoEnMemoria?.apellido}`;
  this.emailService
    .enviarEmail(
      `${emailDestinatario}`,
      `${emailAsunto}`,
      `
        <div style="
          font-family: 'Segoe UI', system-ui, -apple-system, BlinkMacSystemFont,
                       'Roboto', 'Helvetica Neue', Arial, sans-serif;
          font-size: 1rem;
          line-height: 1.6;
        ">
          <p>Hola <b>${nombreTitleCase}</b></p>

          <div style="
            background-color: ${this.clienteSeleccionadoEnMemoria?.aprobado
              ? "rgba(27, 234, 4, 0.293)"
              : "rgba(234, 4, 4, 0.293)"};
            border-radius: 5px;
            padding: 10px;
            font-family: 'Poppins', 'Segoe UI', system-ui, -apple-system, sans-serif;
          ">
            <p>
              ${
                this.clienteSeleccionadoEnMemoria?.aprobado
                  ? 'Su cuenta de Saosa App fue <b>aprobada</b>.'
                  : 'Lamentablemente su cuenta de Saosa App fue <b>rechazada</b>.'
              }
            </p>
            ${
              this.clienteSeleccionadoEnMemoria?.aprobado
                ? '<p>¡Bienvenido/a a nuestra aplicación!</p>'
                : ''
            }
          </div>

          <p style="
            margin-top: 16px;
            font-family: 'Georgia', 'Times New Roman', serif;
          ">
            Saludos,<br/>
            <b style="
              color: #f48c2b;
              font-family: 'Poppins', 'Segoe UI', system-ui, -apple-system, sans-serif;
            ">
              Equipo de Saosa App.
            </b>
          </p>

          <img 
            src="https://swquydrhgbqepahokscj.supabase.co/storage/v1/object/public/imagenes_app/logo_transparente.png" 
            alt="Logo" 
            width="120"
            style="margin-top: 8px;"
          />
        </div>
      `
    )
    .subscribe({
      next: (res) => {
        console.log('Correo enviado:', res);
      },
      error: (err) => {
        console.error('Error al enviar correo:', err);
      },
    });
}

}


