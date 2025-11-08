import { Component, inject, signal } from '@angular/core';
import { CommonModule, DecimalPipe } from '@angular/common';
import {
  IonHeader, IonToolbar, IonTitle, IonButtons, IonButton,
  IonContent, IonList, IonItem, IonLabel
} from '@ionic/angular/standalone';
import { Router } from '@angular/router';

import { PedidosService } from 'src/app/servicios/pedidos.service';
import { PushService } from 'src/app/servicios/push-service';
import { QrScannerService } from 'src/app/servicios/qr-scanner.service';
import { SaosaSpinnerComponent } from 'src/app/componentes/saosa-spinner/saosa-spinner.component';
import { ToastComponent } from 'src/app/comp-reutilizables/toast/toast.component';
import { firstValueFrom } from 'rxjs';

@Component({
  selector: 'app-cuenta-delivery',
  standalone: true,
  imports: [
    CommonModule, DecimalPipe,
    IonHeader, IonToolbar, IonTitle, IonButtons, IonButton,
    IonContent, IonList, IonItem, IonLabel,
    SaosaSpinnerComponent, ToastComponent
  ],
  templateUrl: './cuenta-delivery.component.html',
  styleUrls: ['./cuenta-delivery.component.scss'],
})
export class CuentaDeliveryComponent {
  private router   = inject(Router);
  private pedidos  = inject(PedidosService);
  private push     = inject(PushService);
  private qr       = inject(QrScannerService);

  // UI
  cargando = signal(false);
  toasts: { id: number; mensaje: string; tipo: 'success'|'danger'|'info'; duracion: number }[] = [];
  private nextId = 0;
  private toast(m: string, tipo: 'success'|'danger'|'info'='info', ms=3000) {
    const id = this.nextId++;
    this.toasts.push({ id, mensaje: m, tipo, duracion: ms });
    setTimeout(() => this.toasts = this.toasts.filter(t => t.id !== id), ms);
  }

  // Datos
  items = signal<Array<{ producto: string; cantidad: number; unitario: number; importe: number }>>([]);
  totalSinDesc = signal(0);
  descPct = signal(0);
  propina = signal(0);
  total = signal(0);
  propinaPct = signal<number | null>(null);

  // 👉 Flag local: pago bloqueado hasta escanear QR válido en esta sesión
  qrPropinaValidada = signal(false);

  // ===== Helpers (idénticos a salón) =====
  private calcularBasePropina(): number {
    const subtotal = Number(this.totalSinDesc?.() ?? 0);
    const desc = Number(this.descPct?.() ?? 0);
    const base = subtotal * (1 - (desc / 100));
    return Math.max(0, base);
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

  // ===== Ciclo de vida =====
  async ionViewWillEnter() {
    this.cargando.set(true);
    try {
      const pedidoId = this.pedidos.getCurrentPedidoId() ?? null;
      if (!pedidoId) { this.cerrar(); return; }

      const data = await this.pedidos.obtenerCuenta(pedidoId);
      this.items.set(data.items);
      this.totalSinDesc.set(Number(data.total_sin_descuento || 0));
      this.descPct.set(Number(data.descuento_pct || 0));
      this.propina.set(Number(data.propina || 0));
      this.total.set(Number(data.total || 0));

      const base = this.calcularBasePropina();
      const prop = Number(data.propina || 0);
      this.propinaPct.set(base > 0 ? Math.round((prop / base) * 100) : 0);

      // 👉 Siempre arrancamos bloqueando el pago hasta escanear QR ahora
      this.qrPropinaValidada.set(false);
    } catch (e) {
      console.error('[CuentaDelivery] load error', e);
      this.cerrar();
    } finally {
      this.cargando.set(false);
    }
  }

  // ===== Propina por QR (idéntico a salón) =====
  async escanearPropina() {
    this.cargando.set(true);
    try {
      const raw = await this.qr.leerTextoQR();
      const percent = this.parseTipPercentFromQRStrict(String(raw ?? ''));
      if (percent === null) {
        this.qrPropinaValidada.set(false);
        this.toast('QR de propina inválido', 'danger');
        return;
      }
      this.propinaPct.set(percent);

      const base = this.calcularBasePropina();
      const monto = Math.round((base * percent / 100) * 100) / 100;

      const pedidoId = this.pedidos.getCurrentPedidoId();
      if (!pedidoId) return;

      await this.pedidos.setPropina(pedidoId, monto);

      const data = await this.pedidos.obtenerCuenta(pedidoId);
      this.propina.set(Number(data.propina || 0));
      this.total.set(Number(data.total || 0));

      this.qrPropinaValidada.set(true); // 👉 habilita el botón
      this.toast('Seleccionaste propina', 'success');
    } catch {
      this.qrPropinaValidada.set(false);
      this.toast('No se pudo escanear', 'danger');
    } finally {
      this.cargando.set(false);
    }
  }

  // 👉 Helper usado por el [disabled] del botón
  pagarHabilitado() {
    return this.qrPropinaValidada();
  }

  // ===== Pago =====
  async pagarAhora() {
    // 👉 Guardia extra
    if (!this.pagarHabilitado()) {
      this.toast('Primero escaneá el QR de propina para pagar.', 'info');
      return;
    }

    this.cargando.set(true);
    try {
      const pedidoId = this.pedidos.getCurrentPedidoId();
      if (!pedidoId) return;

      await this.pedidos.marcarPagoPendienteDeConfirmacion(pedidoId);

      await firstValueFrom(
        this.push.enviarPushPorRol(
          ['duenio','supervisor'],
          'Pago iniciado (delivery)',
          `Pedido #${pedidoId} inició pago`
        )
      );

      this.toast('Pago iniciado', 'success');
      this.cerrar();
    } catch (e) {
      console.error(e);
      this.toast('No se pudo iniciar el pago', 'danger');
    } finally {
      this.cargando.set(false);
    }
  }

  cerrar() {
    this.router.navigate(['/home'], { replaceUrl: true });
  }
}
