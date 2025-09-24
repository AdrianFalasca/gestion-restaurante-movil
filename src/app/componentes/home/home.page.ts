import { Component, inject, OnInit, signal } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { IonContent, IonButton, IonIcon, IonSpinner, ToastController } from '@ionic/angular/standalone';
import { AuthService } from 'src/app/servicios/auth-service';
import { NavbarComponent } from "../navbar/navbar.component";
import { QrScannerService } from 'src/app/servicios/qr-scanner.service';
import { EsperaService } from 'src/app/servicios/espera-service';
import { Rol } from 'src/app/enums/enums';

// Push
import { PushService } from 'src/app/servicios/push-service';
import { lastValueFrom } from 'rxjs';

@Component({
  selector: 'app-home',
  templateUrl: 'home.page.html',
  styleUrls: ['home.page.scss'],
  standalone: true,
  imports: [IonContent, IonButton, IonIcon, IonSpinner, NavbarComponent, RouterLink, RouterLink],
})
export class HomePage implements OnInit {
  auth = inject(AuthService);
  private qr = inject(QrScannerService);
  private espera = inject(EsperaService);
  private toast = inject(ToastController);
  private push = inject(PushService);
  protected readonly Rol = Rol;

  // Estado de UI (signals)
  isScanning = signal(false);
  isJoining  = signal(false);   // spinner/lock para "Entrar a la fila"
  scanned    = signal(false);   // QR válido leído (pero aún no en fila)
  enFila     = signal(false);   // ya anotado en la lista
  private lastScanText: string | null = null;

  constructor(private router: Router) {}
  ngOnInit() {}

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

      // === AVISO LOCAL ===
      (await this.toast.create({
        message: 'QR válido ✔️ Elegí una opción: Entrar a la fila o Ver encuestas.',
        duration: 2200,
        color: 'tertiary',
      })).present();

      // === ENVÍO DE PUSH AL MAITRE (estado "PL": el cliente ya puede ver encuestas) ===
      // Texto pedido: "Asignar Mesa a Cliente". Enviamos una ruta placeholder para que el toast tenga botón.
      try {
        await lastValueFrom(
          this.push.enviarPushPorRolConLink(
            ['maitre'],
            'Asignar Mesa a Cliente',
            'Cliente en sala listo para asignación.',
            '/maitre/asignar' // placeholder: luego lo cambiás a la ruta real
          )
        );
        console.log('[Push] enviado a maitre (PL)');
      } catch (e) {
        console.warn('[Push] error enviando notificación a maitre:', e);
      }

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
