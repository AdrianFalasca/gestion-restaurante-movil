import { Component, OnInit, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import {
  IonContent, IonHeader, IonToolbar, IonTitle,
  IonButton, IonGrid, IonRow, IonCol, IonImg
} from '@ionic/angular/standalone';

import { lastValueFrom } from 'rxjs';

import { MesasService, MesaRow } from 'src/app/servicios/mesas-service';
import { EsperaService, EsperaItem } from 'src/app/servicios/espera-service';
import { UsuarioService } from 'src/app/servicios/usuario-service';
import { NavbarComponent } from "../navbar/navbar.component";
import { SaosaSpinnerComponent } from "../saosa-spinner/saosa-spinner.component";
import { OkModalComponent } from "../modales/ok-modal/ok-modal.component";

// ⬇️ IMPORTAR el servicio de push
import { PushService } from 'src/app/servicios/push-service';

interface EsperaUI extends EsperaItem {}

@Component({
  selector: 'app-asignar-mesas',
  standalone: true,
  imports: [
    CommonModule,
    IonContent, IonHeader, IonToolbar, IonTitle,
    IonButton, IonGrid, IonRow, IonCol, IonImg,
    NavbarComponent, SaosaSpinnerComponent, OkModalComponent
  ],
  templateUrl: './asignar-mesas.page.html',
  styleUrls: ['./asignar-mesas.page.scss'],
})
export class AsignarMesasPage implements OnInit {
  private mesasSvc  = inject(MesasService);
  private esperaSvc = inject(EsperaService);
  private usuarios  = inject(UsuarioService);
  // ⬇️ INYECTAR PushService
  private push      = inject(PushService);

  cargando = signal<boolean>(false);

  // Datos
  mesasDisponibles = signal<MesaRow[]>([]);
  listaEspera      = signal<EsperaUI[]>([]);

  // Selección de cliente (lista_espera)
  seleccion        = signal<EsperaUI | null>(null);

  // Enriquecimiento usuarios
  usuariosById     = signal<Record<string, { nombre?: string; email?: string }>>({});

  // Modal OK
  okShow    = signal<boolean>(false);
  okTitulo  = signal<string>('Operación exitosa');
  okMensaje = signal<string>('');
  okBoton   = signal<string>('Aceptar');

  async ngOnInit(): Promise<void> {
    await this.refrescar();
  }

  async refrescar(): Promise<void> {
    this.cargando.set(true);
    try {
      // Mesas disponibles
      const mesas = await this.mesasSvc.listarMesas();
      this.mesasDisponibles.set((mesas ?? []).filter(m => (m.estado ?? 'disponible') === 'disponible'));

      // Lista de espera (estado 'esperando')
      const espera = await this.esperaSvc.listarActivos();
      this.listaEspera.set(espera);

      // Enriquecer nombres (nombre/email)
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

  // Helpers UI
  nombreDeUsuario(id: number | string): string {
    const key = String(id);
    const u = this.usuariosById()[key];
    return u?.nombre || u?.email || `Usuario ${key.slice(0, 6)}`;
  }

  seleccionarCliente(row: EsperaUI) {
    this.seleccion.set(row);
  }

  async asignar(mesa: MesaRow) {
    const cliente = this.seleccion();
    if (!cliente) return;

    this.cargando.set(true);
    try {
      // 1) Asignar y cerrar espera
      await this.mesasSvc.asignarMesa(mesa.id as number, cliente.usuario_id as number);
      await this.esperaSvc.marcarAtendido(cliente.id as number);

      // 2) Enviar PUSH al usuario asignado (por usuario_id)
      try {
        const resp: any = await lastValueFrom(
          this.push.enviarPushAUsuario(
            cliente.usuario_id as number,
            '¡Tu mesa está lista!',
            `Te asignamos la mesa #${mesa.numero_de_mesa}.`,
            { route: '/mis-reservas' } // opcional
          )
        );
        console.log('[Push] response:', resp); // debería tener ok/sent/pruned/total
      } catch (e) {
        console.error('[Push] HTTP error:', e);
      }

      // 3) Modal de feedback
      const userName = this.nombreDeUsuario(cliente.usuario_id);
      this.okTitulo.set('Mesa asignada');
      this.okMensaje.set(`La mesa #${mesa.numero_de_mesa} fue asignada a ${userName}.`);
      this.okBoton.set('Aceptar');
      this.okShow.set(true);

      // 4) Refresco UI
      await this.refrescar();
      this.seleccion.set(null);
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

  // trackBy genérico
  trackById = (_: number, x: { id: number | string }) => x.id;
}
