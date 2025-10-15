import { Component, inject, signal } from '@angular/core';
import { CommonModule, DecimalPipe, NgIf } from '@angular/common';
import {
  IonHeader, IonToolbar, IonTitle, IonButtons, IonButton,
  IonContent, IonList, IonItem, IonLabel, IonBadge, IonInput, IonBackButton, IonItemDivider } from '@ionic/angular/standalone';
import { ModalController } from '@ionic/angular';
import { Router } from '@angular/router';
import { PushService } from 'src/app/servicios/push-service';
import { PedidosService } from 'src/app/servicios/pedidos.service';
import { SaosaSpinnerComponent } from 'src/app/componentes/saosa-spinner/saosa-spinner.component';


@Component({
  selector: 'app-cuenta',
  standalone: true,
  templateUrl: './cuenta.component.html',
  styleUrls: ['./cuenta.component.scss'],
  imports: [IonItemDivider, 
    CommonModule, DecimalPipe,
    IonHeader, IonToolbar, IonTitle, IonButtons, IonButton, 
    IonContent, IonList, IonItem, IonLabel, IonInput, SaosaSpinnerComponent,
  ],
})
export class CuentaComponent {
  private pedidosSrv = inject(PedidosService);
  private modalCtrl = inject(ModalController, { optional: true });
  private pushService = inject(PushService);
  private router = inject(Router);

  cargando = signal(false);

  items = signal<Array<{ producto: string; cantidad: number; unitario: number; importe: number }>>([]);
  totalSinDesc = signal(0);
  descPct = signal(0);
  propina = signal(0);
  total = signal(0);
  esModal = signal(false);

    // Toast:
  toasts: { id: number; mensaje: string; tipo: 'success' | 'danger' | 'info'; duracion: number }[] = [];
  private nextId = 0;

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
    } catch (e) {
      console.error('[Cuenta] load error', e);
      await this.cerrar(); 
    }finally{
      this.cargando.set(false);
    }
  }

  async cambiarPropina(v: unknown) {
   const pedidoId = this.pedidosSrv.getCurrentPedidoId() ?? null;

    if (!pedidoId) return;

    const monto = Math.max(0, Number(v ?? 0));
    await this.pedidosSrv.setPropina(pedidoId, monto);

    const data = await this.pedidosSrv.obtenerCuenta(pedidoId);
    this.propina.set(Number(data.propina || 0));
    this.total.set(Number(data.total || 0));
  }

    // ---------------------- TOAST ----------------------
  mostrarToast(mensaje: string, tipo: 'success' | 'danger' | 'info' = 'info') {
    const id = this.nextId++;
    this.toasts.push({ id, mensaje, tipo, duracion: 3000 });

    
    setTimeout(() => {
      this.toasts = this.toasts.filter(t => t.id !== id);
    }, 3000);
  }

  async pagarSimulado() {
   const pedidoId = this.pedidosSrv.getCurrentPedidoId() ?? null;

    if (!pedidoId) return;
    this.cargando.set(true)

    try {  
      await this.pedidosSrv.marcarPagoPendienteDeConfirmacion(pedidoId);

      this.pushService.enviarPushPorRol(['duenio', 'supervisor', 'mozo'], 'Pago iniciado', 'Cliente pagó la cuenta')
      .subscribe({
        next: () => {
          this.mostrarToast('Cliente pagó la cuenta', 'success');
        },
        error: () => {
          this.mostrarToast('Error. Cliente no pudo pagar la cuenta', 'danger');
        }
      });

      await this.cerrar();
    } catch (e) {
      
    }finally{
      this.cargando.set(false)
    }
  }

  async cerrar() {
    // si es modal, lo cerramos; sino volvemos a home
    const top = await this.modalCtrl?.getTop();
    if (top) await top.dismiss();
    else this.router.navigate(['/home']);
  }
}
