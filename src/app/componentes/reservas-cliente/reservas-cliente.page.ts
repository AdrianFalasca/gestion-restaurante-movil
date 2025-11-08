import { Component, computed, effect, inject, signal, OnDestroy } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import {
  IonContent, IonDatetime, IonButton, IonIcon, IonSpinner, IonList, IonItem, IonLabel, IonBadge, IonCard, IonCardHeader, IonCardTitle, IonCardSubtitle
} from '@ionic/angular/standalone';
import { addIcons } from 'ionicons';
import { calendarOutline, timeOutline, checkmarkCircle, alertCircle } from 'ionicons/icons';
import { ReservasService, Reserva } from 'src/app/servicios/reservas-service';
import { ToastComponent } from 'src/app/comp-reutilizables/toast/toast.component';
import { NavbarComponent } from "src/app/comp-reutilizables/navbar/navbar.component";
import { PushService } from 'src/app/servicios/push-service';
import { toReservaUI, ReservaUI } from 'src/app/utils/reservas-view.utils';
import { ViewChild, ElementRef } from '@angular/core';
import { SaosaSpinnerComponent } from '../saosa-spinner/saosa-spinner.component';
import { listOutline } from 'ionicons/icons';
import { firstValueFrom } from 'rxjs';

@Component({
  standalone: true,
  selector: 'app-reservas-cliente',
  imports: [
    CommonModule, FormsModule,
    IonContent, IonDatetime, IonButton, IonIcon, IonSpinner,
    IonBadge, IonCard, IonCardHeader, IonCardTitle, IonCardSubtitle,
    ToastComponent, NavbarComponent, SaosaSpinnerComponent
  ],
  templateUrl: './reservas-cliente.page.html',
  styleUrls: ['./reservas-cliente.page.scss']
})
export class ReservasClientePage implements OnDestroy {
  private reservasSrv = inject(ReservasService);
  private pushService = inject(PushService);
  private db = this.reservasSrv['db'];
  private auth = this.reservasSrv['auth'];

  @ViewChild(IonContent) content!: IonContent;
@ViewChild('misReservasRef') misReservasRef!: ElementRef<HTMLElement>;

  heroImg = 'assets/saosa-logo.png';
  heroTitle = 'Nueva reserva';
  heroSubtitle = 'Confirmá tu visita en segundos';

  readonly diasVentana = 30;
  public horasPermitidas = Array.from({ length: 16 }, (_, i) => i + 8);

  r = signal<string>('');
  creando = signal(false);

  // Lista UI
  reservasUI = signal<ReservaUI[]>([]);
  cargandoLista = signal<boolean>(true);
  realtimeSub: any = null;


  constructor() {
    addIcons({ calendarOutline, timeOutline, checkmarkCircle, alertCircle,listOutline });
    this.cargarLista();          
    this.subscribirRealtime();    
  }

  async cargarLista() {
  const userId = this.auth.usuarioActual?.id;
  if (!userId) {           
    this.cargandoLista.set(false);
    return;
  }
  this.cargandoLista.set(true);
  try {
    const rows = await this.reservasSrv.listarTodasDelUsuario(userId);
    this.reservasUI.set(rows.map(r => toReservaUI(r, 45)));
  } finally {
    this.cargandoLista.set(false);
  }
}


  subscribirRealtime() {
    const user = this.auth.usuarioActual;
    if (!user) return;
    this.realtimeSub = this.db
      .channel('rt-reservas-cliente')
      .on('postgres_changes',
        { event: '*', schema: 'public', table: 'reservas', filter: `cliente_id=eq.${user.id}` },
        async () => { await this.cargarLista(); }
      )
      .subscribe();
  }

  ngOnDestroy() {
    if (this.realtimeSub) this.db.removeChannel(this.realtimeSub);
  }


  minIso = computed(() => {
    const ahora = new Date();
    const proximaHora = this.roundToNextHour(ahora);
    const hoy0800 = new Date(ahora.getFullYear(), ahora.getMonth(), ahora.getDate(), 8, 0, 0, 0);
    const min = proximaHora.getTime() > hoy0800.getTime() ? proximaHora : hoy0800;
    return this.toLocalISO(min);
  });
  maxIso = computed(() => {
    const max = new Date();
    max.setDate(max.getDate() + this.diasVentana);
    return this.toLocalISO(max);
  });
  private roundToNextHour(d: Date): Date {
    const ms = 1000 * 60 * 60;
    return new Date(Math.ceil(d.getTime() / ms) * ms);
  }
  private toLocalISO(d: Date): string {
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

  async crearUna() {
    if (!this.r()) return this.mostrarToast('Elegí fecha y hora', 'danger');
    const seleccion = new Date(this.r()!);
    if (isNaN(seleccion.getTime())) return this.mostrarToast('Fecha inválida', 'danger');
    const ahora = new Date();
    if (seleccion.getTime() <= ahora.getTime()) return this.mostrarToast('La reserva debe ser a futuro', 'danger');

    const limite = new Date(); limite.setDate(limite.getDate() + this.diasVentana);
    if (seleccion.getTime() > limite.getTime())
      return this.mostrarToast(`Dentro de los próximos ${this.diasVentana} días`, 'danger');

    try {
  this.creando.set(true);

  await this.reservasSrv.crear(this.r()!); // el service guarda ISO UTC
  this.mostrarToast('Reserva solicitada. Te enviaremos un correo con la respuesta.', 'success');

  // Esperar la push y ver el resultado real
  const res = await firstValueFrom(
    this.pushService.enviarPushPorRol(['duenio'], 'Notificación de reservas', 'Pedido de reserva')
  );
  console.log('Push enviada:', res);

  this.r.set('');
  await this.cargarLista();
} catch (e: any) {
  console.error('Error reserva/push:', e);
  this.mostrarToast(e?.message ?? 'Error creando la reserva', 'danger');
} finally {
  this.creando.set(false);
}}

  irAMisReservas() {
      const el = this.misReservasRef?.nativeElement;
      if (!el || !this.content) return;
      const y = el.getBoundingClientRect().top + (window.scrollY || 0) - 12; // padding
  
      this.content.scrollToPoint(0, y, 400);
}

  // toasts
  toasts: { id: number; mensaje: string; tipo: 'success'|'danger'|'info'; duracion: number }[] = [];
  private nextId = 0;
  mostrarToast(mensaje: string, tipo: 'success'|'danger'|'info' = 'info') {
    const id = this.nextId++;
    this.toasts.push({ id, mensaje, tipo, duracion: 3000 });
    setTimeout(() => { this.toasts = this.toasts.filter(t => t.id !== id); }, 3000);
  }
}
