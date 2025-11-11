import { Component, inject } from '@angular/core';
import { NavbarComponent } from '../../comp-reutilizables/navbar/navbar.component';
import { ConfirmacionModalComponent } from '../modales/confirmacion-modal/confirmacion-modal.component';
import { OkModalComponent } from '../modales/ok-modal/ok-modal.component';
import { ToastComponent } from '../../comp-reutilizables/toast/toast.component';
import { EmailService } from 'src/app/servicios/email-service';
import { IonicModule } from "@ionic/angular";
import { FormsModule } from "@angular/forms";
import { VibrationService } from 'src/app/servicios/vibracion.service';
import { Router } from '@angular/router';

// 👇 Push
import { PushService } from 'src/app/servicios/push-service';
import { LocalNotifications } from '@capacitor/local-notifications';
import { RouterLink } from '@angular/router';
import { SaosaCardComponent } from '../../comp-reutilizables/saosa-card/saosa-card.component';
import { SaosaHeroComponent } from 'src/app/comp-reutilizables/saosa-hero/saosa-hero.component';
import { FechaArgentinaPipe } from 'src/app/pipe/FechaArgentinaPipe';
import { fechaHoraArgentinaNow } from 'src/app/utilidades/fechaHoraArgentinaNow';

@Component({
  selector: 'app-test',
  templateUrl: './test.component.html',
  styleUrls: ['./test.component.scss'],
  standalone: true,
  imports: [
    NavbarComponent,
    OkModalComponent,
    ConfirmacionModalComponent,
    ToastComponent,
    IonicModule,
    FormsModule,
    RouterLink,
    SaosaCardComponent,
    SaosaHeroComponent,
  ]
})
export class TestComponent {

  constructor(
    private emailService: EmailService,
    private pushService: PushService
  ) { }

  // Modal: inicializacion
  tituloModal = '';
  mensajeModal = '';
  // variables que muestra los distintos modales
  mostrarModalOk = false;
  mostrarModalConfirm = false;
  numeroMesa = 0;

  nombreTitleCase = "Fernando malinwiodaw";
  clienteSeleccionadoEnMemoria = true

  emailDestinatario: string = "";
  emailAsunto: string = "saosaApp";
  emailMensaje: string = `<div style="font-family: Verdana, Geneva, Tahoma, sans-serif; font-size: 2em;">
                <p>Hola <b> ${this.nombreTitleCase}</b></p>
              <div style="background-color: ${this.clienteSeleccionadoEnMemoria ? "rgba(27, 234, 4, 0.293)" : "rgba(234, 4, 4, 0.293)"};
              border-radius: 5px; padding: 10px">
                <p> ${this.clienteSeleccionadoEnMemoria ? "Su cuenta de Saosa App fué <b>aprobada</b>" : "Lamentablemente su cuenta de Saosa App fue <b>rechazada</b>"}.</p>
                ${this.clienteSeleccionadoEnMemoria ? "Bienvenido/a a nuestra aplicación!" : ""}</p>
                <p> </p>
                </div>
              <p>Saludos,<br/> <b style="color: #f48c2b;">Equipo de Saosa App.</b></p>
              <img src="https://swquydrhgbqepahokscj.supabase.co/storage/v1/object/public/imagenes_app/logo_transparente.png" alt="Logo" width="120" />
          </div>`;

  // Toast:
  toasts: { id: number; mensaje: string; tipo: 'success' | 'danger' | 'info'; duracion: number }[] = [];
  private nextId = 0;

  public vib = inject(VibrationService);
  private router = inject(Router);

  imprimir() {
    console.log("destinatario: ", this.emailDestinatario);
  }

  enviarMailTest() {
    this.enviarMail("fernandojose595@gmail.com", this.emailAsunto, this.emailMensaje);
  }

  // ---------------------- MODAL OK ----------------------
  abrirModalOk(titulo: string, mensaje: string) {
    this.tituloModal = titulo;
    this.mensajeModal = mensaje;
    this.mostrarModalOk = true;
  }

  cerrarModalOk() {
    console.log('Modal Aceptar: ✅');
    this.mostrarToast('modal ok', 'success')
    this.mostrarModalOk = false;
  }

  // ------------------- MODAL CONFIRMACION ----------------------
  abrirModalConfirm(titulo: string, mensaje: string) {
    this.tituloModal = titulo;
    this.mensajeModal = mensaje;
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

  // ---------------------- EMAIL ----------------------
  enviarMail(emailDestinatario: string, emailAsunto: string, emailMensaje: string) {
    this.emailService
      .enviarEmail(
        `${emailDestinatario}`,
        `${emailAsunto}`,
        `${emailMensaje}`
      )
      .subscribe({
        next: (res) => {
          console.log('Correo enviado:', res);
          this.mostrarToast(`${(res as any).message}`, 'success')
        },
        error: (err) => {
          console.error('Error al enviar correo:', err);
          this.mostrarToast(`${(err as any).error.message}`, 'danger');
        },
      });
  }

  // ---------------------- PUSH: PRUEBAS ----------------------
  enviarNotiDuenio() {
    this.pushService.enviarPushPorRol(['duenio'], 'Noti de prueba', 'Hola dueño!')
      .subscribe({
        next: (res) => {
          console.log('Push dueño:', res);
          this.mostrarToast('Push enviada a DUEÑO', 'success');
        },
        error: (err) => {
          console.error('Error push dueño:', err);
          this.mostrarToast('Error push dueño', 'danger');
        }
      });
  }


  enviarNotiSupervisor() {
    this.pushService.enviarPushPorRol(['supervisor'], 'Noti de prueba', 'Hola supervisor!')
      .subscribe({
        next: (res) => {
          console.log('Push supervisor:', res);
          this.mostrarToast('Push enviada a SUPERVISOR', 'success');
        },
        error: (err) => {
          console.error('Error push supervisor:', err);
          this.mostrarToast('Error push supervisor', 'danger');
        }
      });
  }

  enviarNotiAmbos() {
    this.pushService.enviarPushPorRol(['duenio', 'supervisor'], 'Noti de prueba', 'Hola a ambos!')
      .subscribe({
        next: (res) => {
          console.log('Push ambos:', res);
          this.mostrarToast('Push enviada a ambos', 'success');
        },
        error: (err) => {
          console.error('Error push ambos:', err);
          this.mostrarToast('Error push ambos', 'danger');
        }
      });
  }

  enviarNotiMozo() {
    this.pushService.enviarPushPorRol(['mozo'], 'Noti de prueba mozo', 'Hola Mozo!')
      .subscribe({
        next: (res) => {
          console.log('Push mozo:', res);
          this.mostrarToast('Push enviada al mozo', 'success');
        },
        error: (err) => {
          console.error('Error push mozo:', err);
          this.mostrarToast('Error push mozo', 'danger');
        }
      });
  }



  // === NUEVO: MAITRE ===
  // simple (sin botón en el toast)
  enviarNotiMaitre() {
    this.pushService
      .enviarPushPorRol(['maitre'], 'Asignar Mesa a Cliente', 'Cliente en sala listo para asignación.')
      .subscribe({
        next: (res) => {
          console.log('Push maitre (simple):', res);
          this.mostrarToast('Push enviada a MAITRE', 'success');
        },
        error: (err) => {
          console.error('Error push maitre:', err);
          this.mostrarToast('Error push maitre', 'danger');
        }
      });
  }

  // con botón (usa data.route para que el toast muestre el botón en foreground)
  enviarNotiMaitreConBoton() {
    this.pushService
      .enviarPushPorRolConLink(
        ['maitre'],
        'Asignar Mesa a Cliente',
        'Cliente en sala listo para asignación.',
        '/maitre/asignar' // placeholder; luego poné la ruta real
      )
      .subscribe({
        next: (res) => {
          console.log('Push maitre (con link):', res);
          this.mostrarToast('Push con botón enviada a MAITRE', 'success');
        },
        error: (err) => {
          console.error('Error push maitre (con link):', err);
          this.mostrarToast('Error push maitre (con link)', 'danger');
        }
      });
  }


  // en TestComponent
  testLocalNoti() {
    LocalNotifications.schedule({
      notifications: [{
        id: Date.now() % 100000,
        title: 'Local test',
        body: 'Validando canal y permisos',
        channelId: 'saosa_default',
        extra: { route: '/test' }
      }]
    });
  }


  // ---------------------- JUEGOS ---------------------
  irAJuegos() {
    this.router.navigateByUrl('/juegos/sala-de-juegos');
  }

  // ---------------------- JUEGOS ---------------------
  clickCard() {
    this.mostrarToast("Click boton card", 'success')
  }

  irAMayorMenor() {
    this.router.navigateByUrl('/juegos/mayor-menor');
  }


  hoy() {
    const ahora = fechaHoraArgentinaNow();
    console.log("ahora: ", ahora);
    this.mostrarToast(ahora, 'success')
    console.log(Intl.DateTimeFormat().resolvedOptions().timeZone);
  }
  // vibrar(){
  //   this.vib.error();
  // }

  irAlMenu() {
    if (!this.numeroMesa) return;
    this.router.navigate(['/mesa', this.numeroMesa]);
  }
}
