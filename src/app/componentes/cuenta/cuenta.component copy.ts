// ACA DEBERIA BLOQUEAR EL PAGO HASTA QUE ESCANEE EL QR DE PROPINA
// ACA DEBERIA BLOQUEAR EL PAGO HASTA QUE ESCANEE EL QR DE PROPINA
// ACA DEBERIA BLOQUEAR EL PAGO HASTA QUE ESCANEE EL QR DE PROPINA
// ACA DEBERIA BLOQUEAR EL PAGO HASTA QUE ESCANEE EL QR DE PROPINA
// ACA DEBERIA BLOQUEAR EL PAGO HASTA QUE ESCANEE EL QR DE PROPINA
// ACA DEBERIA BLOQUEAR EL PAGO HASTA QUE ESCANEE EL QR DE PROPINA
// ACA DEBERIA BLOQUEAR EL PAGO HASTA QUE ESCANEE EL QR DE PROPINA
// ACA DEBERIA BLOQUEAR EL PAGO HASTA QUE ESCANEE EL QR DE PROPINA
// ACA DEBERIA BLOQUEAR EL PAGO HASTA QUE ESCANEE EL QR DE PROPINA

import { Component, inject, signal } from '@angular/core';
import { CommonModule, DecimalPipe, NgIf } from '@angular/common';
import {
  IonHeader, IonToolbar, IonTitle, IonButtons, IonButton,
  IonContent, IonList, IonItem, IonLabel, IonBadge, IonInput, IonIcon, IonItemDivider
} from '@ionic/angular/standalone';
import { ModalController } from '@ionic/angular';
import { Router } from '@angular/router';
import { PushService } from 'src/app/servicios/push-service';
import { PedidosService } from 'src/app/servicios/pedidos.service';
import { SaosaSpinnerComponent } from 'src/app/componentes/saosa-spinner/saosa-spinner.component';
import { QrScannerService } from 'src/app/servicios/qr-scanner.service';
import { ToastComponent } from '../../comp-reutilizables/toast/toast.component';
import { firstValueFrom } from 'rxjs';

@Component({
  selector: 'app-cuenta',
  standalone: true,
  templateUrl: './cuenta.component.html',
  styleUrls: ['./cuenta.component.scss'],
  imports: [
    CommonModule, DecimalPipe,
    IonHeader, IonToolbar, IonTitle, IonButtons, IonButton,
    IonContent, IonList, IonItem, IonLabel, SaosaSpinnerComponent, ToastComponent
  ],
})
export class CuentaComponent {
  private pedidosSrv = inject(PedidosService);
  private modalCtrl = inject(ModalController, { optional: true });
  private pushService = inject(PushService);
  private router = inject(Router);
  private qr = inject(QrScannerService);

  mesaNumero = signal<number | null>(null);
  cargando = signal(false);

  items = signal<Array<{ producto: string; cantidad: number; unitario: number; importe: number }>>([]);
  totalSinDesc = signal(0);
  descPct = signal(0);
  propina = signal(0);
  total = signal(0);
  esModal = signal(false);
  propinaPct = signal<number | null>(null);

  // 🔒 Pago habilitado solo tras escaneo QR válido en esta vista
  qrPropinaValidada = signal(false);

  // ---------------------- TOAST ----------------------
  toasts: { id: number; mensaje: string; tipo: 'success' | 'danger' | 'info'; duracion: number }[] = [];
  private nextId = 0;

  mostrarToast(mensaje: string, tipo: 'success' | 'danger' | 'info' = 'info') {
    const id = this.nextId++;
    this.toasts.push({ id, mensaje, tipo, duracion: 3000 });
    setTimeout(() => {
      this.toasts = this.toasts.filter(t => t.id !== id);
    }, 3000);
  }

  async ionViewWillEnter() {
    this.cargando.set(true);
    try {
      this.esModal.set(!!(await this.modalCtrl?.getTop()));

      const pedidoId = this.pedidosSrv.getCurrentPedidoId() ?? null;
      if (!pedidoId) { await this.cerrar(); return; }

      await this.pedidosSrv.solicitarCuenta(pedidoId);
      const data = await this.pedidosSrv.obtenerCuenta(pedidoId);
      this.items.set(data.items);
      this.totalSinDesc.set(Number(data.total_sin_descuento || 0));
      this.descPct.set(Number(data.descuento_pct || 0));
      this.propina.set(Number(data.propina || 0));
      this.total.set(Number(data.total || 0));

      const mesaNum = Number(data.mesa_numero ?? NaN);
      this.mesaNumero.set(mesaNum);

      const base = this.calcularBasePropina();
      const prop = Number(data.propina || 0);
      this.propinaPct.set(base > 0 ? Math.round((prop / base) * 100) : 0);

      // Arrancamos bloqueado hasta un escaneo válido
      this.qrPropinaValidada.set(false);
    } catch (e) {
      console.error('[Cuenta] load error', e);
      await this.cerrar();
    } finally {
      this.cargando.set(false);
    }
  }

  pagarHabilitado() {
    return this.qrPropinaValidada();
  }

  async pagarSimulado() {
    // Guardia extra
    if (!this.pagarHabilitado()) {
      this.mostrarToast('Escaneá el QR de propina para habilitar el pago.', 'info');
      return;
    }

    this.cargando.set(true);
    const pedidoId = this.pedidosSrv.getCurrentPedidoId() ?? null;
    if (!pedidoId) { this.cargando.set(false); return; }
    const mesaNum = this.mesaNumero();

    try {
      await firstValueFrom(
        this.pushService.enviarPushPorRol(
          ['mozo'],
          'Cliente pide cuenta al mozo',
          `Cliente de la mesa ${mesaNum} pide la cuenta`
        )
      );

      await this.pedidosSrv.marcarPagoPendienteDeConfirmacion(pedidoId);

      await firstValueFrom(
        this.pushService.enviarPushPorRol(
          ['duenio', 'supervisor', 'mozo'],
          'Pago iniciado',
          `Cliente de la mesa ${mesaNum} pagó la cuenta`
        )
      );

      this.mostrarToast('Pagaste la cuenta', 'success');
      await this.cerrar();
    } catch (e) {
      this.mostrarToast('Error. Cliente no pudo pagar la cuenta', 'danger');
    } finally {
      this.cargando.set(false);
    }
  }

  async cerrar() {
    const top = await this.modalCtrl?.getTop();
    if (top) await top.dismiss();
    else this.router.navigate(['/home']);
  }

  async cambiarPropina(v: unknown) {
    const pedidoId = this.pedidosSrv.getCurrentPedidoId() ?? null;
    if (!pedidoId) return;

    const monto = Math.max(0, Number(v ?? 0));
    await this.pedidosSrv.setPropina(pedidoId, monto);

    const data = await this.pedidosSrv.obtenerCuenta(pedidoId);
    this.propina.set(Number(data.propina || 0));
    this.total.set(Number(data.total || 0));

    const mesaNum = Number(data.mesa_numero ?? NaN);
    this.mesaNumero.set(Number.isFinite(mesaNum) ? mesaNum : null);

    const base = this.calcularBasePropina();
    this.propinaPct.set(base > 0 ? Math.round((this.propina() / base) * 100) : 0);
  }

  private parseTipPercentFromQRStrict(raw: string): number | null {
    if (!raw) return null;
    try {
      const obj = JSON.parse(raw);
      if (obj && Object.prototype.hasOwnProperty.call(obj, 'tip')) {
        const p = Number((obj as { tip: number | string }).tip);
        return [0, 5, 10, 15, 20].includes(p) ? p : null;
      }
    } catch {}
    return null;
  }

  private calcularBasePropina(): number {
    const subtotal = Number(this.totalSinDesc?.() ?? 0);
    const desc = Number(this.descPct?.() ?? 0);
    const base = subtotal * (1 - (desc / 100));
    return Math.max(0, base);
  }

  async escanearPropina() {
    this.cargando.set(true);
    try {
      const raw = await this.qr.leerTextoQR();
      const percent = this.parseTipPercentFromQRStrict(String(raw ?? ''));
      if (percent === null) {
        this.qrPropinaValidada.set(false);
        this.mostrarToast('QR de propina inválido', 'danger');
        return;
      }

      this.propinaPct.set(percent);
      const base = this.calcularBasePropina();
      const monto = Math.round((base * percent / 100) * 100) / 100;

      await this.cambiarPropina(monto);

      this.qrPropinaValidada.set(true); // ✅ habilita el botón
      this.mostrarToast('Seleccionaste propina', 'success');
    } catch {
      this.qrPropinaValidada.set(false);
      this.mostrarToast('No se pudo escanear!!', 'danger');
    } finally {
      this.cargando.set(false);
    }
  }
}
