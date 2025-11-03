import { Component, computed, effect, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import {
  IonContent, IonDatetime,
  IonButton, IonIcon, IonSpinner
} from '@ionic/angular/standalone';
import { addIcons } from 'ionicons';
import { calendarOutline, timeOutline, checkmarkCircle, alertCircle } from 'ionicons/icons';
import { ReservasService } from 'src/app/servicios/reservas-service';
import { ToastComponent } from 'src/app/comp-reutilizables/toast/toast.component';
import { NavbarComponent } from "src/app/comp-reutilizables/navbar/navbar.component";
import { PushService } from 'src/app/servicios/push-service';

@Component({
  standalone: true,
  selector: 'app-reservas-cliente',
  imports: [
    CommonModule, FormsModule,
    IonContent, IonDatetime,
    IonButton, ToastComponent, IonIcon, IonSpinner,
    NavbarComponent
],
  templateUrl: './reservas-cliente.page.html',
  styleUrls: ['./reservas-cliente.page.scss']
})
export class ReservasClientePage {
  private reservas = inject(ReservasService);
  private pushService = inject(PushService);

  heroImg = 'assets/saosa-logo.png';
heroTitle = 'Nueva reserva';
heroSubtitle = 'Confirmá tu visita en segundos';


  /** Ventana máxima para reservar (días a partir de hoy) */
  readonly diasVentana = 30;
  public horasPermitidas = Array.from({ length: 16 }, (_, i) => i + 8);

  // ISO local elegido en el ion-datetime
  r = signal<string>('');
  creando = signal(false);

  constructor() {
    addIcons({ calendarOutline, timeOutline, checkmarkCircle, alertCircle });
  }

 /** ISO mínimo: hoy 08:00 o la próxima hora (lo que sea mayor) */
  minIso = computed(() => {
    const ahora = new Date();
    const proximaHora = this.roundToNextHour(ahora);
    const hoy0800 = new Date(
      ahora.getFullYear(),
      ahora.getMonth(),
      ahora.getDate(),
      8, 0, 0, 0
    );
    const min = proximaHora.getTime() > hoy0800.getTime() ? proximaHora : hoy0800;
    return this.toLocalISO(min);
  });
  /** ISO máximo: ahora + diasVentana */
  maxIso = computed(() => {
    const max = new Date();
    max.setDate(max.getDate() + this.diasVentana);
    return this.toLocalISO(max);
  });

  private roundToNextHour(d: Date): Date {
    const ms = 1000 * 60 * 60; // 60 minutos (1 hora)
    return new Date(Math.ceil(d.getTime() / ms) * ms);
  }

  private toLocalISO(d: Date): string {
    // Genera un ISO con offset local (YYYY-MM-DDTHH:mm:ss±HH:MM) que respeta zona horaria del dispositivo
    const tzOffsetMin = d.getTimezoneOffset();
    const sign = tzOffsetMin > 0 ? '-' : '+';
    const pad = (n: number) => String(Math.floor(Math.abs(n))).padStart(2, '0');
    const yyyy = d.getFullYear();
    const mm = pad(d.getMonth() + 1);
    const dd = pad(d.getDate());
    const hh = pad(d.getHours());
    const mi = pad(d.getMinutes());
    const ss = pad(d.getSeconds());
    const offH = pad(Math.trunc(Math.abs(tzOffsetMin) / 60));
    const offM = pad(Math.abs(tzOffsetMin) % 60);
    return `${yyyy}-${mm}-${dd}T${hh}:${mi}:${ss}${sign}${offH}:${offM}`;
  }

  // Toast:
  toasts: { id: number; mensaje: string; tipo: 'success' | 'danger' | 'info'; duracion: number }[] = [];
  private nextId = 0;

  async crearUna() {
    if (!this.r()) {
      return this.mostrarToast('Elegí fecha y hora', 'danger');
    }

    
    const seleccion = new Date(this.r()!);
    if (isNaN(seleccion.getTime())) {
      return this.mostrarToast('Fecha inválida', 'danger');
    }

    const ahora = new Date();
    if (seleccion.getTime() <= ahora.getTime()) {
      return this.mostrarToast('La reserva debe ser a futuro', 'danger');
    }

    // límite superior preventivo
    const limite = new Date();
    limite.setDate(limite.getDate() + this.diasVentana);
    if (seleccion.getTime() > limite.getTime()) {
      return this.mostrarToast(`La fecha debe estar dentro de los próximos ${this.diasVentana} días`, 'danger');
    }

    try {
      this.creando.set(true);
      
      await this.reservas.crear(this.r()!);
      
      await this.pushService.enviarPushPorRol(['duenio', 'supervisor'], 'Notificación de reservas', 'Pedido de reserva')
      await this.mostrarToast('Reserva solicitada. Te enviaremos un email con la respuesta.', 'success');
      this.r.set('');
    } catch (e: any) {
      this.mostrarToast(e?.message ?? 'Error creando la reserva', 'danger');
    } finally {
      this.creando.set(false);
    }
  }

    // ---------------------- TOAST ----------------------
  mostrarToast(mensaje: string, tipo: 'success' | 'danger' | 'info' = 'info') {
    const id = this.nextId++;
    this.toasts.push({ id, mensaje, tipo, duracion: 3000 });

    
    setTimeout(() => {
      this.toasts = this.toasts.filter(t => t.id !== id);
    }, 3000);
  }
}
