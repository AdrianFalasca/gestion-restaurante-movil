import { Component, inject, OnInit, OnDestroy, signal, NgZone } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { IonContent, IonButton, IonIcon, IonSpinner, ToastController } from '@ionic/angular/standalone';
import { AuthService } from 'src/app/servicios/auth-service';
import { NavbarComponent } from "../../comp-reutilizables/navbar/navbar.component";
import { QrScannerService } from 'src/app/servicios/qr-scanner.service';
import { EsperaService } from 'src/app/servicios/espera-service';
import { Rol } from 'src/app/enums/enums';

// Push
import { PushService } from 'src/app/servicios/push-service';

// Mesas
import { MesasService, MesaRow } from 'src/app/servicios/mesas-service';


@Component({
  selector: 'app-home',
  templateUrl: 'home.page.html',
  styleUrls: ['home.page.scss'],
  standalone: true,
  imports: [IonContent, IonButton, IonIcon, IonSpinner, NavbarComponent, RouterLink],
})
export class HomePage implements OnInit, OnDestroy {
  auth = inject(AuthService);
  private qr = inject(QrScannerService);
  private espera = inject(EsperaService);
  private toast = inject(ToastController);
  private push = inject(PushService);
  private mesas = inject(MesasService);
  private zone = inject(NgZone);
  protected readonly Rol = Rol;

  // Estado de UI (signals)
  isScanning = signal(false);
  isJoining  = signal(false);
  scanned    = signal(false);
  enFila     = signal(false);
  private lastScanText: string | null = null;

  // Mesa asignada en tiempo real
  mesaAsignada = signal<MesaRow | null>(null);
  private supa = this.auth.supabaseService.supabase;
  private mesaChannel: ReturnType<typeof this.supa.channel> | null = null;

  constructor(private router: Router) {}
  ngOnInit() {}

  // ✅ SIEMPRE chequeamos mesa al entrar, aunque no esté en fila
  async ionViewDidEnter() {
    await this.iniciarWatcherMesaAsignada();
  }

  ngOnDestroy(): void {
    if (this.mesaChannel) {
      this.supa.removeChannel(this.mesaChannel);
      this.mesaChannel = null;
    }
  }

  // === Flujo de QR / Lista de espera ===
  async escanearListaEspera() {
    if (this.isScanning()) return;
    this.isScanning.set(true);
    try {
      const txtRaw = await this.qr.leerTextoQR();
      if (!txtRaw) throw new Error('No se leyó ningún código');

      const txt = String(txtRaw).trim().toLowerCase();
      const esListaEspera =
        txt === 'lista_espera' ||
        txt.includes('lista_espera') ||
        txt.startsWith('http://') ||
        txt.startsWith('https://');

      if (!esListaEspera) {
        throw new Error(`QR inválido para la sala de espera (leído: ${txtRaw})`);
      }

      // ✅ QR válido, pero NO anoto todavía: muestro opciones
      this.lastScanText = txtRaw;
      this.scanned.set(true);

      (await this.toast.create({
        message: 'QR válido ✔️ Elegí una opción: Entrar a la fila o Ver encuestas.',
        duration: 2200,
        color: 'tertiary',
      })).present();

    } catch (e: any) {
      (await this.toast.create({
        message: e?.message || 'Error al escanear',
        duration: 2600,
        color: 'danger',
      })).present();
    } finally {
      this.isScanning.set(false);
    }
  }

  async entrarAFila() {
    if (this.isJoining() || this.enFila()) return;
    this.isJoining.set(true);
    try {
      await this.espera.anotarme();  // recién acá se escribe en la tabla

      this.enFila.set(true);
      (await this.toast.create({
        message: '¡Te anotamos en la lista de espera!',
        duration: 2000,
        color: 'success',
      })).present();

      // Push al maître
      this.push.enviarPushPorRolConLink(
        ['maitre'],
        'Asignar Mesa a Cliente',
        'Nuevo cliente se registró en la lista de espera.',
        '/maitre/asignar'
      ).subscribe({
        next: (res) => console.log('[Push] enviada al maitre:', res),
        error: (err) => console.warn('[Push] error al maitre:', err),
      });

      // Watcher de mesa asignada
      await this.iniciarWatcherMesaAsignada();

    } catch (e: any) {
      (await this.toast.create({
        message: e?.message || 'No se pudo anotar en la lista',
        duration: 2600,
        color: 'danger',
      })).present();
    } finally {
      this.isJoining.set(false);
    }
  }

  verEncuestas() {
    this.router.navigateByUrl('/encuestas');
  }

  resetEscaneo() {
    this.scanned.set(false);
    this.lastScanText = null;
  }

  // ===== Realtime: mesa asignada =====
  private async iniciarWatcherMesaAsignada() {
    const user = this.auth.usuarioActual;
    if (!user?.id) return;

    const uid = user.id; // congelado para closures

    // 1) Chequeo inicial SIEMPRE (para ocultar "Escanear" si ya tiene mesa)
    try {
      const mesa = await this.mesas.getMesaAsignadaDeUsuario(uid);
      this.zone.run(() => {
        this.mesaAsignada.set(mesa);
        if (mesa) this.enFila.set(false); // al asignar, ya no estás en la fila
      });
    } catch (e) {
      console.error('Error consulta inicial mesa asignada:', e);
    }

    // 2) Suscripción realtime solo si todavía no hay mesa o está en fila
    if (this.mesaAsignada() && !this.enFila()) {
      // ya tenés mesa y no estás en fila -> no hace falta abrir canal
      return;
    }

    if (this.mesaChannel) {
      this.supa.removeChannel(this.mesaChannel);
      this.mesaChannel = null;
    }

    this.mesaChannel = this.supa
      .channel(`mesa-asignada-${uid}`)
      .on(
        'postgres_changes',
        { schema: 'public', table: 'mesas', event: 'UPDATE', filter: `usuario_asignado_id=eq.${uid}` },
        async () => { await this.refrescarMesaAsignada(uid); }
      )
      .on(
        'postgres_changes',
        { schema: 'public', table: 'mesas', event: 'INSERT', filter: `usuario_asignado_id=eq.${uid}` },
        async () => { await this.refrescarMesaAsignada(uid); }
      )
      .subscribe();
  }

  private async refrescarMesaAsignada(usuarioId: number) {
    try {
      const mesa = await this.mesas.getMesaAsignadaDeUsuario(usuarioId);
      this.zone.run(() => {
        this.mesaAsignada.set(mesa);
        if (mesa) {
          this.enFila.set(false); // ya no estás en la fila
          if (this.mesaChannel) {
            this.supa.removeChannel(this.mesaChannel);
            this.mesaChannel = null;
          }
        }
      });
    } catch (e) {
      console.error('Error refrescando mesa asignada:', e);
    }
  }

async verMiMesaEscaneando() {
  try {
    // 1) Leer QR
    const txt = await this.qr.leerTextoQR();
    if (!txt) throw new Error('No se leyó ningún QR');

    // 2) Extraer NÚMERO de mesa
    const numero = this.mesas.parseMesaIdFromQr(String(txt));
    if (!numero || Number.isNaN(numero)) {
      throw new Error('QR inválido: no se detectó número de mesa.');
    }

    // 3) Obtener el usuario_asignado_id de esa mesa (por número)
    const asignadoId = await this.mesas.getUsuarioAsignadoIdPorNumero(numero);

    // Usuario actual (numérico, de tu tabla "usuarios")
    const miUsuarioId = this.auth.usuarioActual?.id ?? null;

    // 4) Validar que sea TU mesa (ids numéricos deben coincidir)
    if (miUsuarioId == null || asignadoId !== miUsuarioId || asignadoId == null) {
      (await this.toast.create({
        message: `El QR ${numero} no corresponde a tu mesa asignada.`,
        duration: 2200,
        color: 'danger',
      })).present();
      return;
    }

    // 5) Navegar por NÚMERO de mesa
    await this.router.navigate(['/mesa', numero]);
  } catch (e: any) {
    console.error(e);
    (await this.toast.create({
      message: e?.message ?? 'Error al escanear el QR.',
      duration: 2600,
      color: 'danger',
    })).present();
  }
}

irAlChatMesa() {
    // Intentamos tomar el número de mesa asignada
    const mesa = this.mesaAsignada?.(); // asumiendo que mesaAsignada() es un signal que devuelve { numero_de_mesa: number }
    const numero = mesa?.numero_de_mesa;

    if (!numero) {
      // Si querés, podés mostrar tu toast reutilizable si lo tenés en este componente
      // this.mostrarToast('Necesitás tener una mesa asignada para chatear', 'info');
      return;
    }

    this.router.navigate(['/chat/mesa', numero]);
  }


}
