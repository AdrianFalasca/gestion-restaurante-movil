import { Component, inject, OnInit, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { IonContent, IonItem, IonLabel, IonList, IonButton, IonInput, IonSelect, IonSelectOption, ToastController } from '@ionic/angular/standalone';
import { ReservasService, Reserva } from 'src/app/servicios/reservas-service';
import { MesasService, MesaRow } from 'src/app/servicios/mesas-service';
import { EmailService } from 'src/app/servicios/email-service';
import { PushService } from 'src/app/servicios/push-service';
import { UserPushTokensService } from 'src/app/servicios/user-push-tokens.service';

@Component({
  standalone: true,
  selector: 'app-reservas-admin',
  imports: [CommonModule, IonContent, IonList, IonItem, IonLabel, IonButton, IonInput, IonSelect, IonSelectOption],
  templateUrl: './reservas-admin.page.html'
})
export class ReservasAdminPage implements OnInit {
  private reservas = inject(ReservasService);
  private mesas = inject(MesasService);
  private email = inject(EmailService);
  private push = inject(PushService);
  private tokens = inject(UserPushTokensService);
  private toast = inject(ToastController);

  lista = signal<Reserva[]>([]);
  mesasDisponibles = signal<MesaRow[]>([]);
  motivo = signal<Record<number,string>>({}); // reservaId -> texto

  async ngOnInit() {
    await this.refrescar();
  }

  private async refrescar() {
    this.lista.set(await this.reservas.listarPendientes());
    // mesas libres
    this.mesasDisponibles.set(await this.mesas.listarMesas());
  }

  async confirmar(r: Reserva, mesaId: number) {
    try {
      await this.reservas.confirmar(r.id, mesaId);
      // Push para dueño/supervisor listado (para checklist)
      try {
        const toks = await this.tokens.getByRoles(['duenio','supervisor']);
        await this.push.enviarPushPorRol(toks, 'Reserva confirmada', `Reserva #${r.id} confirmada en mesa ${mesaId}`);
      } catch {}
      // Email al cliente
      await this.enviarEmailConfirmacion(r);
      (await this.toast.create({message:'Confirmada', duration:1600, color:'success'})).present();
      await this.refrescar();
    } catch (e:any) {
      (await this.toast.create({message:e.message ?? 'Error', duration:1800, color:'danger'})).present();
    }
  }

  async rechazar(r: Reserva) {
    const msg = this.motivo()[r.id] ?? '';
    if (!msg.trim()) {
      (await this.toast.create({message:'Indicá un motivo', duration:1600, color:'warning'})).present();
      return;
    }
    await this.reservas.rechazar(r.id, msg.trim());
    await this.enviarEmailRechazo(r, msg.trim());
    (await this.toast.create({message:'Rechazada', duration:1600, color:'medium'})).present();
    await this.refrescar();
  }

  private async enviarEmailConfirmacion(r: Reserva) {
    const clienteMail = 'adrifalasca@hotmail.com';
    const html = this.htmlMail(`
      <h2>¡Tu reserva fue <b>confirmada</b>!</h2>
      <p><b>Fecha:</b> ${new Date(r.fecha_hora).toLocaleString()}</p>
      <p>Te esperamos. Recordá que la mesa se mantiene 45 minutos.</p>
    `);
    await this.email.enviarEmail(clienteMail, 'Reserva confirmada – SAOSA', html).toPromise();
  }

  private async enviarEmailRechazo(r: Reserva, motivo: string) {
    const clienteMail = 'adrifalasca@hotmail.com';
    const html = this.htmlMail(`
      <h2>Lamentamos informarte que tu reserva fue <b>rechazada</b>.</h2>
      <p><b>Motivo:</b> ${motivo}</p>
      <p>Podés volver a intentar en otros horarios.</p>
    `);
    await this.email.enviarEmail(clienteMail, 'Reserva rechazada – SAOSA', html).toPromise();
  }

  private htmlMail(inner: string): string {
    // Logo, fuentes, colores y tamaños personalizados (no los default)
    return `
    <div style="font-family: Inter, Arial, sans-serif; background:#0f1023; color:#eaf0ff; padding:24px">
      <div style="max-width:560px;margin:0 auto;background:#141633;border-radius:16px;padding:24px;border:1px solid #2a2e6a">
        <div style="text-align:center;margin-bottom:16px">
          <img src="https://your-public-bucket/saosa-logo.png" width="120" height="120" style="border-radius:24px; box-shadow:0 6px 24px rgba(0,0,0,.35)" alt="SAOSA"/>
          <h1 style="margin:12px 0 0;font-size:24px;letter-spacing:.5px;color:#ffb703;">SAOSA Reservas</h1>
        </div>
        <div style="font-size:16px;line-height:1.6">${inner}</div>
        <p style="font-size:12px;margin-top:20px;opacity:.8">Este es un correo automático. No respondas a este mensaje.</p>
      </div>
    </div>`;
  }
}
