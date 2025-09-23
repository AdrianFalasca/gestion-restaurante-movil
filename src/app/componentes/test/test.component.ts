import { Component } from '@angular/core';
import { NavbarComponent } from '../navbar/navbar.component';
import { ConfirmacionModalComponent } from '../modales/confirmacion-modal/confirmacion-modal.component';
import { OkModalComponent } from '../modales/ok-modal/ok-modal.component';
import { ToastComponent } from '../toast/toast.component';
import { EmailService } from 'src/app/servicios/email-service';
import { IonicModule } from "@ionic/angular";
import { FormsModule, ReactiveFormsModule } from "@angular/forms";



@Component({
  selector: 'app-test',
  templateUrl: './test.component.html',
  styleUrls: ['./test.component.scss'],
  standalone: true,
  imports: [NavbarComponent, OkModalComponent, ConfirmacionModalComponent, ToastComponent, IonicModule, FormsModule]
})
export class TestComponent {

  constructor(private emailService: EmailService) { }
  // Modal: inicializacion
  titulo = '';
  mensaje = '';
  // variables que muestra los distintos modales
  mostrarModalOk = false;
  mostrarModalConfirm = false;
  emailDestinatario: string = "";
  emailAsunto: string = "saosaApp";
  emailMensaje: string = "Mail enviado desde saosaApp";

  // Toast:
  toasts: { id: number; mensaje: string; tipo: 'success' | 'danger' | 'info'; duracion: number }[] = [];
  private nextId = 0;

  imprimir() {
    console.log("destinatario: ", this.emailDestinatario);
  }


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

  enviar() {
    this.emailService
      .enviarEmail(
        `${this.emailDestinatario}`,
        `${this.emailAsunto}`,
        `${this.emailMensaje}`
      )
      .subscribe({
        next: (res) => {
          console.log('Correo enviado:', res);
          this.mostrarToast(`${(res as any).message}`, 'success')
        },
        error: (err) => {
          console.error('Error enviando correo:', err);
          this.mostrarToast(`${(err as any).error.message}`, 'danger');
        },
      });
  }


}
