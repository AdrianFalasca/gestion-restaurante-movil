import { Component, inject, OnInit, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { UsuarioService } from 'src/app/servicios/usuario-service';
import { Usuario } from 'src/app/interfaces/interfaces';
import { NavbarComponent } from '../navbar/navbar.component';
import { IonicModule } from '@ionic/angular';
import { ConfirmacionModalComponent } from '../modales/confirmacion-modal/confirmacion-modal.component';
import { ToastComponent } from '../toast/toast.component';

@Component({
  selector: 'app-aprobacion-clientes',
  templateUrl: './aprobacion-clientes.page.html',
  styleUrls: ['./aprobacion-clientes.page.scss'],
  standalone: true,
  imports: [NavbarComponent, IonicModule, FormsModule, ConfirmacionModalComponent, ToastComponent]
})
export class AprobacionClientesPage implements OnInit {
  us = inject(UsuarioService);
  clientes: Usuario[] = [];
  fotoDefault = "assets/imgs/userAnon.png";
  clienteActivo = false;
  proximoEstado = false;
  cliente: Usuario | null = null;
  clienteEnMemoria: Usuario | null = null;
  isProcesando = signal(false);
  filtro: string = 'all';

  toasts: { id: number; mensaje: string; tipo: 'success' | 'danger' | 'info'; duracion: number }[] = [];
  private nextId = 0;

  miTituloModal = '';
  miMensajeModal = '';
  mostrarModalConfirm = false;

  constructor() { }

  ngOnInit() {
    this.traerClientesNoAprobados();
  }

  setAprobado(cliente: any, valor: boolean) {
  cliente.aprobado = valor;
  this.onToggleChange(cliente, valor); // tu función de actualización
}

  onToggleChange(cliente: any, valor: boolean) {
    cliente.aprobado = valor;
    console.log(`Cliente ${cliente.nombre} aprobado:`, cliente.aprobado);
    this.isProcesando.set(true);
    try {
      this.us.modificarUsuario(cliente).then(({ data, error, count, status, statusText }) => {
        setTimeout(() => this.isProcesando.set(false), 500);
      })
    } finally {
      console.log(`Cliente ${cliente.nombre} aprobado:`, cliente.aprobado);
    }
  }

  verDetalle(cliente: Usuario) {
    console.log('Cliente seleccionado:', cliente);
  }

  traerClientesNoAprobados() {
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
    this.onFiltroChange(valor); // llama a tu función de filtrado
  }

  get clientesFiltrados() {
    switch (this.filtro) {
      case 'approved':
        return this.clientes.filter(c => c.aprobado);
      case 'rejected':
        return this.clientes.filter(c => !c.aprobado);
      default:
        return this.clientes;
    }
  }

  probarSpinner() {
    this.isProcesando.set(true);
    setTimeout(() => this.isProcesando.set(false), 1500);
  }


}
// 10 varillas 3/8
// 100 tuerca
// 100 areandelas
// 10 cinta cinta sin pegamento
// 10 con pegamento





