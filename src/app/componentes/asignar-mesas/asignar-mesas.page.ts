import { Component, OnInit, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import {
  IonContent, IonHeader, IonToolbar, IonTitle,
  IonButton, IonGrid, IonRow, IonCol, IonImg, IonBadge, IonInfiniteScrollContent } from '@ionic/angular/standalone';
import { lastValueFrom } from 'rxjs';

import { MesasService, MesaRow } from 'src/app/servicios/mesas-service';
import { EsperaService, EsperaItem } from 'src/app/servicios/espera-service';
import { UsuarioService } from 'src/app/servicios/usuario-service';
import { NavbarComponent } from "../../comp-reutilizables/navbar/navbar.component";
import { SaosaSpinnerComponent } from "../saosa-spinner/saosa-spinner.component";
import { OkModalComponent } from "../modales/ok-modal/ok-modal.component";
import { ConfirmacionModalComponent } from '../modales/confirmacion-modal/confirmacion-modal.component';
import { PushService } from 'src/app/servicios/push-service';
import { ToastComponent } from 'src/app/comp-reutilizables/toast/toast.component';
import { EstadoMesaPipe } from 'src/app/pipe/estado-mesa-pipe';

interface EsperaUI extends EsperaItem { }

@Component({
  selector: 'app-asignar-mesas',
  standalone: true,
  imports: [IonInfiniteScrollContent, 
    CommonModule,
    IonContent,
    IonButton, IonGrid, IonRow, IonCol,
    NavbarComponent, SaosaSpinnerComponent, OkModalComponent,
    IonBadge, ConfirmacionModalComponent, ToastComponent, EstadoMesaPipe
  ],
  templateUrl: './asignar-mesas.page.html',
  styleUrls: ['./asignar-mesas.page.scss'],
})
export class AsignarMesasPage implements OnInit {
  private mesasSvc = inject(MesasService);
  private esperaSvc = inject(EsperaService);
  private usuarios = inject(UsuarioService);
  private push = inject(PushService);

  cargando = signal<boolean>(false);

  mesasDisponibles = signal<MesaRow[]>([]);
  listaEspera = signal<EsperaUI[]>([]);
  seleccion = signal<EsperaUI | null>(null);

  usuariosById = signal<Record<string, { nombre?: string; email?: string }>>({});

  okShow = signal<boolean>(false);
  okTitulo = signal<string>('Operación exitosa');
  okMensaje = signal<string>('');
  okBoton = signal<string>('Aceptar');

  //  Modal de confirmación
  mostrarConfirmacion = signal<boolean>(false);
  mesaSeleccionada = signal<MesaRow | null>(null);

  // Tiast:
  // Toast:
  toasts: { id: number; mensaje: string; tipo: 'success' | 'danger' | 'info'; duracion: number }[] = [];
  private nextId = 0;

  async ngOnInit(): Promise<void> {
    await this.refrescar();
  }

  async refrescar(): Promise<void> {
    this.cargando.set(true);
    try {
      const mesas = await this.mesasSvc.listarMesas();

         // ⬇️ NUEVO: excluir mesas reservadas del listado donde se asigna
    const sinReservadas = (mesas ?? []).filter(m => (m.estado ?? 'disponible') !== 'reservada');

      const sorted = sinReservadas
        .slice()
        .sort((a, b) => {
          const aDisp = (a.estado ?? 'disponible') === 'disponible' ? 0 : 1;
          const bDisp = (b.estado ?? 'disponible') === 'disponible' ? 0 : 1;
          if (aDisp !== bDisp) return aDisp - bDisp; // ✅ primero disponibles
          return Number(a.numero_de_mesa) - Number(b.numero_de_mesa); // ✅ luego orden numérico
        });
      this.mesasDisponibles.set(sorted);

      const espera = await this.esperaSvc.listarActivos();
      this.listaEspera.set(espera);

      const ids = Array.from(new Set(espera.map(e => e.usuario_id).filter(v => v !== null && v !== undefined)));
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
    } finally {
      this.cargando.set(false);
    }
  }


  nombreDeUsuario(id: number | string): string {
    const u = this.usuariosById()[String(id)];
    return u?.nombre || u?.email || `Usuario ${String(id).slice(0, 6)}`;
  }

  seleccionarCliente(row: EsperaUI) {
    this.seleccion.set(row);
  }

  isReservada(mesa: MesaRow): boolean {
  return (mesa.estado ?? 'disponible') === 'reservada';
}

  isOcupada(mesa: MesaRow): boolean {
    return (mesa.estado ?? 'disponible') === 'ocupada';
  }

  estadoColor(mesa: MesaRow): 'success' | 'danger' | 'medium' {
    const st = (mesa.estado ?? 'disponible');
    if (st === 'ocupada') return 'danger';
    if (st === 'disponible') return 'success';
    if (st === 'reservada') return 'danger';
    return 'medium';
  }

  estadoLabel(mesa: MesaRow): string {
    const st = (mesa.estado ?? 'disponible');
    if (st === 'ocupada') return 'Ocupada';
    if (st === 'disponible') return 'Disponible';
    if (st === 'reservada') return 'Reservada';
    return st;
  }

  // ⬇️ Abrir modal de confirmación
  abrirConfirmacion(mesa: MesaRow) {
    if (!this.seleccion()) return;

     // ⬇️ NUEVO
    if (this.isReservada(mesa)) {
      this.mostrarToast(`La mesa #${mesa.numero_de_mesa} está reservada y no puede asignarse.`, 'danger');
    return;
  }
    this.mesaSeleccionada.set(mesa);
    this.mostrarConfirmacion.set(true);
  }

  // ⬇️ Manejar respuesta del modal
  onRespuestaConfirmacion(confirmado: boolean) {
    this.mostrarConfirmacion.set(false);
    const mesa = this.mesaSeleccionada();
    if (confirmado && mesa) {
      this.asignar(mesa);
    } else {
      this.mesaSeleccionada.set(null);
    }
  }

  async asignar(mesa: MesaRow) {
    const cliente = this.seleccion();
    if (!cliente) return;
    if (this.isOcupada(mesa)) return;

    // ⬇️ NUEVO: doble check por si cambió el estado
  if (this.isOcupada(mesa) || this.isReservada(mesa)) {
    this.mostrarToast(
      `La mesa #${mesa.numero_de_mesa} ya no está disponible (${this.estadoLabel(mesa)}).`,
      'danger'
    );
    await this.refrescar();
    return;
  }

    this.cargando.set(true);
    try {
      await this.mesasSvc.asignarMesa(mesa.id as number, cliente.usuario_id as number);
      await this.esperaSvc.marcarAtendido(cliente.id as number);

      try {
        const resp: any = await lastValueFrom(
          this.push.enviarPushAUsuario(
            cliente.usuario_id as number,
            '¡Tu mesa está lista!',
            `Te asignamos la mesa #${mesa.numero_de_mesa}.`,
            { route: '/mis-reservas' }
          )
        );
        console.log('[Push] response:', resp);
      } catch (e) {
        console.error('[Push] HTTP error:', e);
      }

      const userName = this.nombreDeUsuario(cliente.usuario_id);
      this.okTitulo.set('Mesa asignada');
      this.okMensaje.set(`La mesa #${mesa.numero_de_mesa} fue asignada a ${userName}.`);
      this.okBoton.set('Aceptar');
      this.okShow.set(true);

      await this.refrescar();
      this.seleccion.set(null);
      this.mesaSeleccionada.set(null);
    } finally {
      this.cargando.set(false);
    }
  }

  cerrarOkModal() {
    this.okShow.set(false);
  }

  tipoMesaLabel(tipo: string): string {
    switch (tipo) {
      case 'vip': return 'VIP';
      case 'mov_reducida': return 'Movilidad Reducida';
      case 'standard': return 'Estándar';
      default: return tipo;
    }
  }
  toastMesaOcupada(mesa: MesaRow) {

  }

  trackById = (_: number, x: { id: number | string }) => x.id;

  // ---------------------- TOAST ----------------------
  mostrarToast(mensaje: string, tipo: 'success' | 'danger' | 'info' = 'info') {
    const id = this.nextId++;
    this.toasts.push({ id, mensaje, tipo, duracion: 3000 });

    // limpiar cuando desaparezca
    setTimeout(() => {
      this.toasts = this.toasts.filter(t => t.id !== id);
    }, 3000);
  }
}
