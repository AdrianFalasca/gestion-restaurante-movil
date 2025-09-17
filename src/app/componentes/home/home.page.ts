import { Component, inject, OnInit, signal } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { IonContent, IonButton, IonIcon, IonSpinner, ToastController, IonItem } from '@ionic/angular/standalone';
import { AuthService } from 'src/app/servicios/auth-service';
import { NavbarComponent } from "../navbar/navbar.component";
import { QrScannerService } from 'src/app/servicios/qr-scanner.service';
import { EsperaService } from 'src/app/servicios/espera.service';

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

  isScanning = signal(false);

  constructor(private router: Router) {}

  ngOnInit() {}

  async escanearListaEspera() {
    if (this.isScanning()) return;
    this.isScanning.set(true);
    try {
      const txtRaw = await this.qr.leerTextoQR();
      if (!txtRaw) throw new Error('No se leyó ningún código');

      // DEBUG opcional para ver qué vino exactamente
      console.log('QR leído:', JSON.stringify(txtRaw));

      const txt = txtRaw.trim().toLowerCase();

      // Si es URL de redirección, podés aceptar también
      const esListaEspera =
        txt === 'lista_espera' ||
        txt.includes('lista_espera') ||
        txt.startsWith('http://') ||
        txt.startsWith('https://');

      if (!esListaEspera) {
        throw new Error(`QR inválido para la sala de espera (leído: ${txtRaw})`);
      }

      await this.espera.anotarme();

      (await this.toast.create({
        message: '¡Te anotamos en la lista de espera!',
        duration: 2000,
        color: 'success',
      })).present();
    } catch (e: any) {
      (await this.toast.create({
        message: e?.message || 'Error al escanear / anotar',
        duration: 2600,
        color: 'danger',
      })).present();
    } finally {
      this.isScanning.set(false);
    }
  }

  get isCocinero(): boolean {
  const rol = ((this.auth.usuarioActual?.rol ?? '') as string)
                .toString()
                .trim()
                .toLowerCase();
  return rol === 'cocinero';
}

  get esBartender(): boolean {
    return (this.auth.usuarioActual?.rol ?? '')
      .toString()
      .trim()
      .toLowerCase() === 'bartender';
  }

}
