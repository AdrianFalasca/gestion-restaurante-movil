import { Component, inject, OnInit, signal, computed } from '@angular/core';
import { CommonModule } from '@angular/common';
import {
  IonContent, IonItem, IonLabel, IonButton,
  IonInput, IonGrid, IonRow, IonCol, 
} from '@ionic/angular/standalone';
import { ReservasService, Reserva } from 'src/app/servicios/reservas-service';
import { MesasService, MesaRow } from 'src/app/servicios/mesas-service';
import { EmailService } from 'src/app/servicios/email-service';
import { UsuarioService } from 'src/app/servicios/usuario-service';
import { fechaAdminDisplay } from 'src/app/utils/fecha-normalizar.util';
import { FormsModule } from '@angular/forms';
import { NavbarComponent } from 'src/app/comp-reutilizables/navbar/navbar.component';
import { SaosaSpinnerComponent } from '../saosa-spinner/saosa-spinner.component';
import { ToastComponent } from 'src/app/comp-reutilizables/toast/toast.component';

@Component({
  standalone: true,
  selector: 'app-reservas-admin',
  imports: [
    IonCol, IonRow, IonGrid,
    CommonModule,
    IonContent, IonItem, IonLabel, IonButton,
    IonInput, NavbarComponent, SaosaSpinnerComponent,
    FormsModule, ToastComponent
  ],
  templateUrl: './reservas-admin.page.html',
  styleUrls: ['./reservas-admin.page.scss']
})
export class ReservasAdminPage implements OnInit {
  private reservas = inject(ReservasService);
  private mesas = inject(MesasService);
  private email = inject(EmailService);
  private usuarios = inject(UsuarioService);

  
  private _cargando = signal(false);
  cargando = computed(() => this._cargando());


  lista = signal<Reserva[]>([]);
  mesasTodas = signal<MesaRow[]>([]);


  motivo = signal<Record<number, string>>({});
  selected = signal<Reserva | null>(null);
  haySeleccion = computed(() => !!this.selected());


  usuariosById = signal<Record<string, { nombre?: string; email?: string }>>({});

   // Toast:
  toasts: { id: number; mensaje: string; tipo: 'success' | 'danger' | 'info'; duracion: number }[] = [];
  private nextId = 0;

  // helpers
  fechaAdmin = fechaAdminDisplay;
  nombreDeUsuario = (id: number | string) => {
    const u = this.usuariosById()[String(id)];
    return u?.nombre || u?.email || `Usuario ${String(id).slice(0,6)}`;
  };

  // ordenar mesas: disponibles primero
  mesasOrdenadas = computed(() => {
    const arr = [...(this.mesasTodas() ?? [])];
    return arr.sort((a, b) => {
      const aDisp = (a.estado ?? 'disponible') === 'disponible' ? 0 : 1;
      const bDisp = (b.estado ?? 'disponible') === 'disponible' ? 0 : 1;
      if (aDisp !== bDisp) return aDisp - bDisp;
      return Number(a.numero_de_mesa ?? a.id) - Number(b.numero_de_mesa ?? b.id);
    });
  });

  async ngOnInit() {
    await this.refrescar(); 
  }


  async refrescar() {
    this._cargando.set(true);
    try {
      this.selected.set(null);

      // reservas pendientes
      const reservas = await this.reservas.listarPendientes();
      this.lista.set(reservas);

      // nombres de usuario
      const ids = Array.from(new Set(reservas.map(r => r.cliente_id).filter(v => v != null)));
      if (ids.length) {
        const detalles = await this.usuarios.traerUsuariosPorIds(ids as any);
        const map: Record<string, { nombre?: string; email?: string }> = {};
        for (const u of detalles) {
          map[String(u.id)] = { nombre: u.nombre, email: u.email };
        }
        this.usuariosById.set(map);
      } else {
        this.usuariosById.set({});
      }

      // mesas 
      const mesas = await this.mesas.listarMesas();
      this.mesasTodas.set(mesas ?? []);
    } catch (e: any) {
      await this.mostrarToast(`Error al cargar`, 'danger');
    } finally {
      this._cargando.set(false);
    }
  }

  
  seleccionarReserva(r: Reserva) {
    if (this.cargando()) return;
    this.selected.set(this.selected()?.id === r.id ? null : r);
  }

  actualizarMotivo(id: number, valor: string) {
    this.motivo.set({ ...this.motivo(), [id]: (valor ?? '').toString() });
  }

  limpiarMotivo() {
    const id = this.selected()?.id;
    if (!id) return;
    const next = { ...this.motivo() };
    delete next[id];
    this.motivo.set(next);
  }

  private isReservada(m: MesaRow) { return (m.estado ?? '').toLowerCase() === 'reservada'; }
  private isOcupada(m: MesaRow)   { return (m.estado ?? '').toLowerCase() === 'ocupada'; }

  tipoMesaLabel(tipo: string) {
    switch ((tipo || '').toLowerCase()) {
      case 'interior': return 'Interior';
      case 'exterior': return 'Exterior';
      default: return tipo || '-';
    }
  }

async asignarDesdeMesa(m: MesaRow) {
  if (this.cargando()) return;

  const r = this.selected();
  if (!r) { await this.mostrarToast('Seleccioná primero una reserva', 'danger'); return; }
  if (this.isReservada(m)) { await this.mostrarToast('La mesa está reservada', 'danger'); return; }
  if (this.isOcupada(m))   { await this.mostrarToast('La mesa está ocupada', 'danger'); return; }

  
  const mesaId     = Number(m.id);                         
  const mesaNumero = String(m.numero_de_mesa ?? m.id);     

  await this.confirmar(r, mesaId, mesaNumero); 
}


async confirmar(r: Reserva, mesaId: number, mesaNumero?: string) {
  this._cargando.set(true);
  try {
      await this.reservas.confirmar(r.id, mesaId);

      const nombreCliente = this.nombreDeUsuario(r.cliente_id);
      
      await this.enviarEmailConfirmacion(r, nombreCliente, mesaNumero);

      await this.mostrarToast(
        `Email enviado por reserva confirmada mesa #${mesaNumero}`, 'success');
      await this.refrescar();
  } catch (e: any) {
      await this.mostrarToast(`Error en la reserva`, 'danger');
  } finally {
      this._cargando.set(false);
  }
}


private async enviarEmailConfirmacion(
  r: Reserva,
  nombreCliente: string,         
  mesaNumero?: string             
) {
  const clienteMail = 'adrifalasca@hotmail.com'; 
  const fecha = fechaAdminDisplay(r.fecha_hora);

  const html = this.htmlMail(`
    <h3>Hola, ${nombreCliente}👋  ¡Tu reserva para la fecha y hora ${fecha}hs fue <b>confirmada</b> por el staff de <b style="color: #f48c2b;" >Saosa App</b>!.</h3>
    <h4>Te asignamos la mesa #${mesaNumero}.</h4>
    <p>Te esperamos. Recordá que la mesa se mantiene 45 minutos.</p>
  `);

  await this.email.enviarEmail(clienteMail, 'Reserva confirmada – SAOSA', html).toPromise();
}


  async rechazar(r: Reserva) {
  const texto = (this.motivo()[r.id] ?? '').trim();
  if (!texto) {
    await this.mostrarToast(`Indica el motiva del rechazo de la reserva`, 'danger');
    return;
  }
  this._cargando.set(true);
  try {
      const nombreCliente = this.nombreDeUsuario(r.cliente_id); 
      await this.reservas.rechazar(r.id, texto);
      await this.enviarEmailRechazo(r, nombreCliente, texto);   
      await this.mostrarToast(`Email enviado por pedido de reserva rechazado.`, 'danger');
      const next = { ...this.motivo() }; delete next[r.id]; this.motivo.set(next);
      await this.refrescar();
  } catch (e: any) {
      await this.mostrarToast(`Error en la reserva`, 'danger');
  } finally {
      this._cargando.set(false);
  }
}

private async enviarEmailRechazo(
  r: Reserva,
  nombreCliente: string,    
  motivo: string
) {
  const clienteMail = 'adrifalasca@hotmail.com';
  const html = this.htmlMail(`
    <h3>Hola, ${nombreCliente}.👋 !Lamentamos informarte que tu reserva fue <b>rechazada</b> por el staff de <b style="color: #f48c2b;" >Saosa App!.</b> </h3>
    <h4>Motivo del rechazo: ${motivo}.</h4>
    <p>Podés volver a intentar en otros horarios.</p>
  `);
  await this.email.enviarEmail(clienteMail, 'Reserva rechazada – SAOSA', html).toPromise();
}


  private htmlMail(inner: string): string {
  return `
  <div style="font-family: Verdana, Geneva, Tahoma, sans-serif; background:#f6f7fb; color:#1f2937; padding:24px;">
    <div style="max-width:660px;margin:0 auto;background:#ffffff;border-radius:16px;padding:24px;border:1px solid #e5e7eb; box-shadow:0 6px 20px rgba(0,0,0,0.06);">
      
      <div style="text-align:center;margin-bottom:16px">
        <img src="https://swquydrhgbqepahokscj.supabase.co/storage/v1/object/public/imagenes_app/logo_transparente.png"
             width="120" height="120" alt="SAOSA" style="display:inline-block"/>
        <h1 style="margin:10px 0 0;font-size:22px;letter-spacing:.3px;color:#f48c2b;">SAOSA Reservas</h1>
      </div>

      <div style="font-size:15px;line-height:1.7; color:#111827;">
        ${inner}
      </div>

      <hr style="border:none;border-top:1px solid #f1f5f9;margin:20px 0"/>

      <p style="font-size:12px;color:#6b7280;margin:0;">
        Este es un correo automático. No respondas a este mensaje.
      </p>
    </div>
  </div>`;
}


  // trackBy helpers
  trackByReserva = (_: number, r: Reserva) => r.id;
  trackByMesa    = (_: number, m: MesaRow) => (m.id ?? m.numero_de_mesa);

  // ---------------------- TOAST ----------------------
  mostrarToast(mensaje: string, tipo: 'success' | 'danger' | 'info' = 'info') {
    const id = this.nextId++;
    this.toasts.push({ id, mensaje, tipo, duracion: 3000 });

    
    setTimeout(() => {
      this.toasts = this.toasts.filter(t => t.id !== id);
    }, 3000);
  }

  
}
