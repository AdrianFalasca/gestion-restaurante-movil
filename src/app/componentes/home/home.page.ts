import { Component, inject, OnInit, OnDestroy, signal, NgZone } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { IonContent, IonButton, IonIcon, IonSpinner, ToastController } from '@ionic/angular/standalone';
import { AuthService } from 'src/app/servicios/auth-service';
import { NavbarComponent } from '../../comp-reutilizables/navbar/navbar.component';
import { QrScannerService } from 'src/app/servicios/qr-scanner.service';
import { EsperaService } from 'src/app/servicios/espera-service';
import { Rol } from 'src/app/enums/enums';

// Push
import { PushService } from 'src/app/servicios/push-service';

// Mesas
import { MesasService, MesaRow } from 'src/app/servicios/mesas-service';
import { RolPipePipe } from 'src/app/pipe/rol-pipe-pipe';
import { UpperCasePipe } from '@angular/common';

type MesaVerificadaStore = { uid: number; numero: number };

@Component({
  selector: 'app-home',
  templateUrl: 'home.page.html',
  styleUrls: ['home.page.scss'],
  standalone: true,
  imports: [
    IonContent,
    IonButton,
    IonIcon,
    IonSpinner,
    NavbarComponent,
    RouterLink, // necesario para [routerLink]
    RolPipePipe, UpperCasePipe
  ],
})
export class HomePage implements OnInit, OnDestroy {
  auth = inject(AuthService);
  private qr = inject(QrScannerService);
  private espera = inject(EsperaService);
  private toast = inject(ToastController);
  private push = inject(PushService);
  private mesas = inject(MesasService);
  private zone = inject(NgZone);
  protected readonly Rol = Rol;

  // Estado de UI (signals)
  isScanning = signal(false);
  isJoining  = signal(false);
  scanned    = signal(false);
  enFila     = signal(false);
  private lastScanText: string | null = null;

  // Mesa asignada y verificación de primer uso
  mesaAsignada     = signal<MesaRow | null>(null);
  mesaVerificada   = signal(false); // ← NUEVO: exige QR la primera vez

  private supa = this.auth.supabaseService.supabase;
  private mesaChannel: ReturnType<typeof this.supa.channel> | null = null;

  constructor(private router: Router) {}

  ngOnInit() {}

  async ionViewDidEnter() {
    await this.iniciarWatcherMesaAsignada();
  }

  ngOnDestroy(): void {
    if (this.mesaChannel) {
      this.supa.removeChannel(this.mesaChannel);
      this.mesaChannel = null;
    }
  }

  // ===== Helpers de cache de número de mesa (comodidad) =====
  private setMesaNumeroCache(n: number) { try { localStorage.setItem('miMesaNumero', String(n)); } catch {} }
  private getMesaNumeroCache(): number | null {
    try { const v = localStorage.getItem('miMesaNumero'); return v ? Number(v) : null; } catch { return null; }
  }
  private clearMesaNumeroCache() { try { localStorage.removeItem('miMesaNumero'); } catch {} }

  // ===== Verificación de primer uso por QR (anti-trampa) =====
  private setMesaVerificada(uid: number, numero: number) {
    try { localStorage.setItem('mesaVerificada', JSON.stringify({ uid, numero } satisfies MesaVerificadaStore)); } catch {}
    this.mesaVerificada.set(true);
  }
  private getMesaVerificada(uid: number, numero: number): boolean {
    try {
      const raw = localStorage.getItem('mesaVerificada');
      if (!raw) return false;
      const parsed = JSON.parse(raw) as MesaVerificadaStore;
      return parsed.uid === uid && parsed.numero === numero;
    } catch { return false; }
  }
  private clearMesaVerificada() {
    try { localStorage.removeItem('mesaVerificada'); } catch {}
    this.mesaVerificada.set(false);
  }
  private syncMesaVerificada(uid: number, mesa: MesaRow | null) {
    if (!mesa) { this.clearMesaVerificada(); return; }
    const ok = this.getMesaVerificada(uid, mesa.numero_de_mesa);
    this.mesaVerificada.set(ok);
  }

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

      if (!esListaEspera) throw new Error(`QR inválido para la sala de espera (leído: ${txtRaw})`);

      // QR válido: luego el usuario decide si entrar a la fila o ver encuestas
      this.lastScanText = txtRaw;
      this.scanned.set(true);

      (await this.toast.create({
        message: 'QR válido ✔️ Elegí una opción: Entrar a la fila o Ver encuestas.',
        duration: 2200,
        color: 'tertiary',
      })).present();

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
      await this.espera.anotarme();  // se escribe en la tabla
      this.enFila.set(true);

      (await this.toast.create({
        message: '¡Te anotamos en la lista de espera!',
        duration: 2000,
        color: 'success',
      })).present();

      // Push al maître
      this.push.enviarPushPorRolConLink(
        ['maitre'],
        'Asignar Mesa a Cliente',
        'Nuevo cliente se registró en la lista de espera.',
        '/maitre/asignar'
      ).subscribe({
        error: (err) => console.warn('[Push] error al maitre:', err),
      });

      await this.iniciarWatcherMesaAsignada();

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

  verEncuestas() { this.router.navigateByUrl('/encuestas'); }
  resetEscaneo() { this.scanned.set(false); this.lastScanText = null; }

  // ===== Realtime: mesa asignada =====
  private async iniciarWatcherMesaAsignada() {
    const user = this.auth.usuarioActual;
    if (!user?.id) return;

    const uid = user.id; // congelado para closures

    // 1) Chequeo inicial SIEMPRE
    try {
      const mesa = await this.mesas.getMesaAsignadaDeUsuario(uid);
      this.zone.run(() => {
        this.mesaAsignada.set(mesa);
        if (mesa) {
          this.enFila.set(false); // deja de estar en fila
          this.setMesaNumeroCache(mesa.numero_de_mesa);
        } else {
          this.clearMesaNumeroCache();
        }
        // Sincroniza flag de verificación en base a storage
        this.syncMesaVerificada(uid, mesa);
      });
    } catch (e) {
      console.error('Error consulta inicial mesa asignada:', e);
    }

    // 2) Si ya tenés mesa y no estás en fila, no abrimos canal
    if (this.mesaAsignada() && !this.enFila()) return;

    if (this.mesaChannel) {
      this.supa.removeChannel(this.mesaChannel);
      this.mesaChannel = null;
    }

    this.mesaChannel = this.supa
      .channel(`mesa-asignada-${uid}`)
      .on(
        'postgres_changes',
        { schema: 'public', table: 'mesas', event: 'UPDATE', filter: `usuario_asignado_id=eq.${uid}` },
        async () => { await this.refrescarMesaAsignada(uid); }
      )
      .on(
        'postgres_changes',
        { schema: 'public', table: 'mesas', event: 'INSERT', filter: `usuario_asignado_id=eq.${uid}` },
        async () => { await this.refrescarMesaAsignada(uid); }
      )
      .subscribe();
  }

  private async refrescarMesaAsignada(usuarioId: number) {
    try {
      const mesa = await this.mesas.getMesaAsignadaDeUsuario(usuarioId);
      this.zone.run(() => {
        const mesaAnterior = this.mesaAsignada();
        this.mesaAsignada.set(mesa);

        if (mesa) {
          this.enFila.set(false);
          this.setMesaNumeroCache(mesa.numero_de_mesa);

          // Si cambió el número de mesa respecto a la verificada, obligamos a re-verificar
          const sigueVerificada = this.getMesaVerificada(usuarioId, mesa.numero_de_mesa);
          this.mesaVerificada.set(sigueVerificada);
          if (!sigueVerificada) this.clearMesaVerificada();

          // Si ya tenés mesa y no estás en fila, podemos cerrar el canal
          if (this.mesaChannel) {
            this.supa.removeChannel(this.mesaChannel);
            this.mesaChannel = null;
          }
        } else {
          // ya no hay mesa asignada -> limpiar todo
          this.clearMesaNumeroCache();
          this.clearMesaVerificada();
        }

        // Si el número de mesa cambió, también invalida verificación
        if (mesa && mesaAnterior && mesa.numero_de_mesa !== mesaAnterior.numero_de_mesa) {
          this.clearMesaVerificada();
        }
      });
    } catch (e) {
      console.error('Error refrescando mesa asignada:', e);
    }
  }

  // ===== Navegación a "mi mesa" con política: PRIMERA VEZ = QR obligatorio =====
  verMiMesa() {
    const uid    = this.auth.usuarioActual?.id ?? null;
    const numero = this.mesaAsignada()?.numero_de_mesa ?? null;

    // Si no hay mesa asignada, no podemos navegar
    if (!uid || !numero) {
      // opcional: toast
      return;
    }

    // Si NO está verificada, la primera vez obliga a escanear
    if (!this.mesaVerificada()) {
      this.verMiMesaEscaneando(); // esto valida QR y recién ahí navega
      return;
    }

    // Ya verificado previamente → navegación directa
    this.router.navigate(['/mesa', numero]);
  }

  // ===== Fallback/Primera vez: escanea y valida que el QR coincide con la mesa asignada =====
  async verMiMesaEscaneando() {
    try {
      const txt = await this.qr.leerTextoQR();
      if (!txt) throw new Error('No se leyó ningún QR');

      const numeroQR = this.mesas.parseMesaIdFromQr(String(txt));
      if (!numeroQR || Number.isNaN(numeroQR)) throw new Error('QR inválido: no se detectó número de mesa.');

      // Validamos contra la asignación real
      const asignadoId = await this.mesas.getUsuarioAsignadoIdPorNumero(numeroQR);
      const miUsuarioId = this.auth.usuarioActual?.id ?? null;

      if (miUsuarioId == null || asignadoId !== miUsuarioId || asignadoId == null) {
        (await this.toast.create({
          message: `El QR ${numeroQR} no corresponde a tu mesa asignada.`,
          duration: 2200,
          color: 'danger',
        })).present();
        return;
      }

      // Además, chequear que el número del QR sea el mismo que la mesa asignada actual
      const numeroAsignadoActual = this.mesaAsignada()?.numero_de_mesa ?? null;
      if (numeroAsignadoActual == null || numeroAsignadoActual !== numeroQR) {
        (await this.toast.create({
          message: `El QR leído (${numeroQR}) no coincide con tu mesa asignada (${numeroAsignadoActual ?? '—'}).`,
          duration: 2600,
          color: 'warning',
        })).present();
        return;
      }

      // OK: marcar verificada y cachear
      this.setMesaNumeroCache(numeroQR);
      this.setMesaVerificada(miUsuarioId, numeroQR);

      await this.router.navigate(['/mesa', numeroQR]);

    } catch (e: any) {
      console.error(e);
      (await this.toast.create({
        message: e?.message ?? 'Error al escanear el QR.',
        duration: 2600,
        color: 'danger',
      })).present();
    }
  }

  irAlChatMesa() {
    const numero = this.mesaAsignada()?.numero_de_mesa ?? this.getMesaNumeroCache();
    if (!numero) return;
    this.router.navigate(['/chat/mesa', numero]);
  }
}
