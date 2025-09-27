import { Component, inject, OnInit, signal } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { IonContent, IonButton, IonIcon, IonSpinner, ToastController } from '@ionic/angular/standalone';
import { AuthService } from 'src/app/servicios/auth-service';
import { NavbarComponent } from "../navbar/navbar.component";
import { QrScannerService } from 'src/app/servicios/qr-scanner.service';
import { EsperaService } from 'src/app/servicios/espera-service';
import { Rol } from 'src/app/enums/enums';
import { MesasService } from 'src/app/servicios/mesas-service';

// Push
import { PushService } from 'src/app/servicios/push-service';

@Component({
  selector: 'app-home',
  templateUrl: 'home.page.html',
  styleUrls: ['home.page.scss'],
  standalone: true,
  imports: [IonContent, IonButton, IonIcon, IonSpinner, NavbarComponent, RouterLink],
})
export class HomePage implements OnInit {
  auth = inject(AuthService);
  private qr = inject(QrScannerService);
  private espera = inject(EsperaService);
  private toast = inject(ToastController);
  private push = inject(PushService);
  private mesasSvc = inject(MesasService);
  protected readonly Rol = Rol;

  // Estado de UI (signals)
  isScanning = signal(false);
  isJoining  = signal(false);   // spinner/lock para "Entrar a la fila"
  scanned    = signal(false);   // QR válido leído (pero aún no en fila)
  enFila     = signal(false);   // ya anotado en la lista
  private lastScanText: string | null = null;

  constructor(private router: Router) {}
  ngOnInit() {}

  /**
   * Al entrar a la vista: si ya tenés una mesa asignada, te llevo directo.
   * (Usa MesasService; no requiere realtime acá).
   */
  async ionViewDidEnter() {
    try {
      const userId = this.auth.usuarioActual?.id;
      if (!userId) return;

      const mesa = await this.mesasSvc.getMesaAsignadaDeUsuario(userId);
      if (mesa) {
        // Si tu ruta de detalle de mesa recibe "numero_de_mesa", ajustalo:
        // this.router.navigate(['/mesa', mesa.numero_de_mesa]);
        this.router.navigate(['/mesa', mesa.id ?? mesa.numero_de_mesa ?? mesa]); // fallback
      }
    } catch (e) {
      console.warn('No se pudo verificar mesa asignada:', e);
    }
  }

  // === Flujo de QR / Lista de espera ===
  async escanearListaEspera() {
    if (this.isScanning()) return;
    this.isScanning.set(true);
    try {
      const txtRaw = await this.qr.leerTextoQR();
      if (!txtRaw) throw new Error('No se leyó ningún código');

      // Si el QR corresponde a una mesa, vamos directo a la vista de mesa
      const mesaNum = this.mesasSvc.parseMesaIdFromQr(txtRaw);
      if (mesaNum != null) {
        await this.router.navigate(['/mesa', mesaNum]);
        return;
      }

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

      // Aviso local
      (await this.toast.create({
        message: 'QR válido ✔️ Elegí una opción: Entrar a la fila o Ver encuestas.',
        duration: 2200,
        color: 'tertiary',
      })).present();

      // Importante: La push se envía únicamente cuando realmente entra a la fila.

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

      // 👉 Enviar push al MAITRE (con botón; ruta placeholder por ahora)
      this.push.enviarPushPorRolConLink(
        ['maitre'],
        'Asignar Mesa a Cliente',
        'Nuevo cliente se registró en la lista de espera.',
        '/maitre/asignar'            // TODO: cambiar por la ruta real cuando exista
      ).subscribe({
        next: (res) => console.log('[Push] enviada al maitre:', res),
        error: (err) => console.warn('[Push] error al maitre:', err),
      });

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

  // (Opcional) Si querés permitir reintentar escaneo
  resetEscaneo() {
    this.scanned.set(false);
    this.lastScanText = null;
  }
}
