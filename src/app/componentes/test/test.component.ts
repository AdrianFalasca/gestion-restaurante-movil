import { Component } from '@angular/core';
import { NavbarComponent } from '../navbar/navbar.component';
import { ConfirmacionModalComponent } from '../modales/confirmacion-modal/confirmacion-modal.component';
import { IonContent, IonButton } from "@ionic/angular/standalone";
import { OkModalComponent } from '../modales/ok-modal/ok-modal.component';
import { ToastComponent } from '../toast/toast.component';



@Component({
  selector: 'app-test',
  templateUrl: './test.component.html',
  styleUrls: ['./test.component.scss'],
  standalone: true,
  imports: [NavbarComponent, IonContent, IonButton, OkModalComponent, ConfirmacionModalComponent, ToastComponent]
})
export class TestComponent {
  // Modal: inicializacion
  titulo = '';
  mensaje = '';
  // variables que muestra los distintos modales
  mostrarModalOk = false;
  mostrarModalConfirm = false;

  // Toast:
  toasts: { id: number; mensaje: string; tipo: 'success' | 'danger' | 'info'; duracion: number }[] = [];
  private nextId = 0;

  // ---------------------- MODAL OK ----------------------
  abrirModalOk(titulo: string, mensaje: string) {
    this.titulo = titulo;
    this.mensaje = mensaje;
    this.mostrarModalOk = true;
  }

  cerrarModalOk() {
    console.log('Modal Ok: ✅');
    this.mostrarToast('modal ok', 'success')
    this.mostrarModalOk = false;
  }

  // ------------------- MODAL CONFIRMACION ----------------------
  abrirModalConfirm(titulo: string, mensaje: string) {
    this.titulo = titulo;
    this.mensaje = mensaje;
    this.mostrarModalConfirm = true;
  }

  cerrarModalConfirm(respuesta: boolean) {
    if (respuesta) {
      this.mostrarToast('modal confirmado', 'success')

      console.log('Modal Confirmacion: ✅');
    } else {
      this.mostrarToast('modal cancelado', 'danger')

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
