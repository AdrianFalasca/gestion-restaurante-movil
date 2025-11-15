import { Component, inject, OnInit, signal, computed, OnDestroy } from '@angular/core';
import { CommonModule } from '@angular/common';
import {
  IonContent, IonItem, IonLabel, IonButton,
  IonInput, IonGrid, IonRow, IonCol, IonModal, IonTextarea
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
import { RealtimeChannel } from '@supabase/supabase-js';
import { AuthService } from 'src/app/servicios/auth-service';


 type UsuarioMini = {
  id: number | string;
  nombre?: string | null;
  apellido?: string | null;
  email?: string | null;
};

@Component({
  standalone: true,
  selector: 'app-reservas-admin',
  imports: [
    IonCol, IonRow, IonGrid,
    CommonModule,
    IonContent, IonItem, IonLabel, IonButton,
    IonInput, NavbarComponent, SaosaSpinnerComponent,
    FormsModule, ToastComponent,
    IonInput, IonModal, IonTextarea,

  ],
  templateUrl: './reservas-admin.page.html',
  styleUrls: ['./reservas-admin.page.scss']
})
export class ReservasAdminPage implements OnInit, OnDestroy  {
  private reservas = inject(ReservasService);
  private mesas = inject(MesasService);
  private email = inject(EmailService);
  private usuarios = inject(UsuarioService);

 private auth = inject(AuthService);
  private supabase = this.auth.supabaseService.supabase;
  private chReservasMesas?: RealtimeChannel;
  
  private _cargando = signal(false);
  cargando = computed(() => this._cargando());


  lista = signal<Reserva[]>([]);
  mesasTodas = signal<MesaRow[]>([]);


  motivo = signal<Record<number, string>>({});
  selected = signal<Reserva | null>(null);
  haySeleccion = computed(() => !!this.selected());

   // Modales
  modalAsignarAbierto = signal(false);
  modalRechazarAbierto = signal(false);

  // Mesa seleccionada en el modal de Aceptar
  mesaSeleccionada = signal<MesaRow | null>(null);



usuariosById = signal<Record<string, { nombre?: string; apellido?: string; email?: string }>>({});

   // Toast:
  toasts: { id: number; mensaje: string; tipo: 'success' | 'danger' | 'info'; duracion: number }[] = [];
  private nextId = 0;

  // helpers
  fechaAdmin = fechaAdminDisplay;

  nombreDeUsuario = (id: number | string) => {
    const u = this.usuariosById()[String(id)];
    if (!u) return `Usuario ${String(id).slice(0, 6)}`;

    const nombre = u.nombre?.trim();
    const apellido = u.apellido?.trim();

    if (nombre && apellido) return `${nombre} ${apellido}`;
    if (nombre) return nombre;
    if (apellido) return apellido;
    return u.email || `Usuario ${String(id).slice(0, 6)}`;
  };




  mesasOrdenadas = computed(() => {
    const arr = [...(this.mesasTodas() ?? [])];
    return arr.sort((a, b) => {
      const aDisp = (a.estado ?? 'disponible') === 'disponible' ? 0 : 1;
      const bDisp = (b.estado ?? 'disponible') === 'disponible' ? 0 : 1;
      if (aDisp !== bDisp) return aDisp - bDisp;
      return Number(a.numero_de_mesa ?? a.id) - Number(b.numero_de_mesa ?? b.id);
    });
  });

    abrirModalAsignar(r: Reserva) {
    if (this.cargando()) return;
    this.selected.set(r);
    this.mesaSeleccionada.set(null);
    this.modalAsignarAbierto.set(true);
  }

  cerrarModalAsignar() {
    this.modalAsignarAbierto.set(false);
    this.mesaSeleccionada.set(null);
    this.selected.set(null);
  }

  abrirModalRechazar(r: Reserva) {
    if (this.cargando()) return;
    this.selected.set(r);
    // Dejamos motivo previo si ya lo había escrito
    this.modalRechazarAbierto.set(true);
  }

  cerrarModalRechazar() {
    this.modalRechazarAbierto.set(false);
    this.selected.set(null);
  }

  seleccionarMesa(m: MesaRow) {
    if (this.isReservada(m) || this.isOcupada(m)) return;
    this.mesaSeleccionada.set(m);
  }

    async confirmarAsignacionDesdeModal() {
    const r = this.selected();
    const m = this.mesaSeleccionada();

    if (!r) {
      await this.mostrarToast('No hay reserva seleccionada', 'danger');
      return;
    }
    if (!m) {
      await this.mostrarToast('Seleccioná una mesa para confirmar', 'danger');
      return;
    }
    if (this.isReservada(m)) {
      await this.mostrarToast('La mesa está reservada', 'danger');
      return;
    }
    if (this.isOcupada(m)) {
      await this.mostrarToast('La mesa está ocupada', 'danger');
      return;
    }

    const mesaId = Number(m.id);
    const mesaNumero = String(m.numero_de_mesa ?? m.id);

    await this.confirmar(r, mesaId, mesaNumero);
    this.cerrarModalAsignar();
  }

    async confirmarRechazoDesdeModal() {
    const r = this.selected();
    if (!r) return;
    await this.rechazar(r);
    // Si el rechazo fue exitoso, el propio rechazar hace refrescar y toasts
    // Cerramos el modal igual (si no hubo motivo, rechazar no hace nada pero el modal sigue abierto)
    if ((this.motivo()[r.id] ?? '').trim()) {
      this.cerrarModalRechazar();
    }
  }



  async ngOnInit() {
    this.setupRealtime(); 
    await this.refrescar(); 
  }

   ngOnDestroy() {
    // Limpieza del canal cuando se destruye la página
    this.chReservasMesas?.unsubscribe();
  }

    private setupRealtime() {
    // Canal compartido para reservas + mesas
    this.chReservasMesas = this.supabase
      .channel('admin-reservas-mesas')
      // Cualquier cambio en reservas
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'reservas',
        },
        payload => {
          const nuevoEstado = (payload.new as any)?.estado;
          const viejoEstado = (payload.old as any)?.estado;

          // Solo re-cargamos si afecta a reservas pendientes
          if (nuevoEstado === 'pendiente' || viejoEstado === 'pendiente') {
            if (!this._cargando()) {
              this.refrescar();
            }
          } else {
            // Por las dudas, si cambia algo que igual te interesa
            if (!this._cargando()) {
              this.refrescar();
            }
          }
        }
      )
      // Cualquier cambio en mesas
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'mesas',
        },
        _payload => {
          if (!this._cargando()) {
            this.refrescar();
          }
        }
      )
      .subscribe();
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

        const map: Record<string, { nombre?: string; apellido?: string; email?: string }> = {};
        for (const u of detalles as UsuarioMini[]) {
          map[String(u.id)] = {
            nombre: u.nombre ?? undefined,
            apellido: u.apellido ?? undefined, // 👈 ya no marca error
            email: u.email ?? undefined,
          };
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
        `Correo electrónico enviado por reserva confirmada mesa #${mesaNumero}`, 'success');
      await this.refrescar();
  } catch (e: any) {
      await this.mostrarToast(`Error en la reserva`, 'danger');
  } finally {
      this._cargando.set(false);
  }
}





  async rechazar(r: Reserva) {
  const texto = (this.motivo()[r.id] ?? '').trim();
  if (!texto) {
    this.mostrarToast(`Indica el motiva del rechazo de la reserva`, 'danger');
    return;
  }
  this._cargando.set(true);
  try {
      const nombreCliente = this.nombreDeUsuario(r.cliente_id); 
      await this.reservas.rechazar(r.id, texto);
      await this.enviarEmailRechazo(r, nombreCliente, texto);   
      this.mostrarToast(`Correo electrónico enviado por pedido de reserva rechazado.`, 'danger');
      const next = { ...this.motivo() }; delete next[r.id]; this.motivo.set(next);
      await this.refrescar();
  } catch (e: any) {
      this.mostrarToast(`Error en la reserva`, 'danger');
  } finally {
      this._cargando.set(false);
  }
}

private statusBox(
  variant: 'ok' | 'error',
  inner: string
): string {
  const bg =
    variant === 'ok'
      ? 'rgba(27, 234, 4, 0.293)'
      : 'rgba(234, 4, 4, 0.293)';
  const border =
    variant === 'ok'
      ? '1px solid rgba(27, 234, 4, 0.45)'
      : '1px solid rgba(234, 4, 4, 0.45)';

  return `
    <div style="
      background-color:${bg}; 
      border:${border}; 
      border-radius:8px; 
      padding:12px 14px; 
      margin:12px 0;
      font-family: 'Poppins', 'Segoe UI', system-ui, -apple-system, sans-serif;
    ">
      ${inner}
    </div>
  `;
}

private firmaSaosa(): string {
  return `
    <p style="
      margin-top:16px;
      font-family: 'Georgia', 'Times New Roman', serif;
    ">
      Saludos,<br>
      <b style="
        color:#f48c2b;
        font-family: 'Poppins', 'Segoe UI', system-ui, -apple-system, sans-serif;
      ">
        Equipo de Saosa App.
      </b>
    </p>
  `;
}


private htmlMail(inner: string): string {
  return `
  <div style="
    font-family: 'Segoe UI', system-ui, -apple-system, BlinkMacSystemFont, 
                 'Roboto', 'Helvetica Neue', Arial, sans-serif;
    background:#f6f7fb; 
    color:#1f2937; 
    padding:24px;
  ">
    <div style="
      max-width:660px;
      margin:0 auto;
      background:#ffffff;
      border-radius:16px;
      padding:24px;
      border:1px solid #e5e7eb; 
      box-shadow:0 6px 20px rgba(0,0,0,0.06);
    ">
      
      <div style="text-align:center;margin-bottom:16px">
        <img src="https://swquydrhgbqepahokscj.supabase.co/storage/v1/object/public/imagenes_app/logo_transparente.png"
             width="120" height="120" alt="SAOSA" style="display:inline-block"/>
        <h1 style="
          margin:10px 0 0;
          font-size:22px;
          letter-spacing:.3px;
          color:#f48c2b;
          font-family: 'Poppins', 'Segoe UI', system-ui, -apple-system, sans-serif;
        ">
          SAOSA Reservas
        </h1>
      </div>

      <div style="
        font-size:15px;
        line-height:1.7; 
        color:#111827;
        font-family: 'Segoe UI', 'Roboto', system-ui, -apple-system, sans-serif;
      ">
        ${inner}
        <hr style="border:none;border-top:1px solid #f1f5f9;margin:20px 0"/>
        <p style="font-size:12px;color:#6b7280;margin:0;">
          Este es un correo automático. No respondas a este mensaje.
        </p>
      </div>
    </div>
  </div>`;
}



private async enviarEmailRechazo(
  r: Reserva,
  nombreCliente: string,
  motivo: string
) {
  const clienteMail = 'adrifalasca@hotmail.com';
  const fecha = fechaAdminDisplay(r.fecha_hora);

  const inner = `
    <p>Hola <b>${nombreCliente}</b> 👋</p>
    ${this.statusBox('error', `
      <p>Lamentamos informarte que tu reserva para <b>${fecha} hs</b> fue <b>rechazada</b> por el staff de <b style="color:#f48c2b;">Saosa App</b>.</p>
      <p><b>Motivo del rechazo:</b> ${motivo}.</p>
    `)}
    <p>Podés volver a intentar en otros horarios.</p>
    ${this.firmaSaosa()}
  `;

  const html = this.htmlMail(inner);

  await this.email
    .enviarEmail(clienteMail, 'Reserva rechazada – SAOSA', html)
    .toPromise();
}

// === CONFIRMACIÓN (bloque VERDE) ===
private async enviarEmailConfirmacion(
  r: Reserva,
  nombreCliente: string,
  mesaNumero?: string
) {
  const clienteMail = 'adrifalasca@hotmail.com';
  const fecha = fechaAdminDisplay(r.fecha_hora);

  const inner = `
    <p>Hola <b>${nombreCliente}</b> 👋</p>
    ${this.statusBox('ok', `
      <p>¡Tu reserva para <b>${fecha} hs</b> fue <b>confirmada</b> por el staff de <b style="color:#f48c2b;">Saosa App</b>!</p>
      ${mesaNumero ? `<p>Te asignamos la mesa <b>#${mesaNumero}</b>.</p>` : ''}
    `)}
    <p>Te esperamos. Recordá que la mesa se mantiene 45 minutos.</p>
    ${this.firmaSaosa()}
    
  `;

  const html = this.htmlMail(inner);

  await this.email
    .enviarEmail(clienteMail, 'Reserva confirmada – SAOSA', html)
    .toPromise();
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
