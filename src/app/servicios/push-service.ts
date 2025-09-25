import { Injectable, inject, NgZone } from '@angular/core';
import { Router } from '@angular/router';
import {
  PushNotifications,
  PushNotificationSchema,
  ActionPerformed,
} from '@capacitor/push-notifications';
import { LocalNotifications } from '@capacitor/local-notifications';
import { ToastController } from '@ionic/angular';
import { HttpClient, HttpHeaders } from '@angular/common/http';
import { environment } from 'src/environments/environment';

@Injectable({ providedIn: 'root' })
export class PushService {
  private _token: string | null = null;
  get token() { return this._token; }

  // helpers
  private toast = inject(ToastController);
  private http = inject(HttpClient);
  private router = inject(Router);
  private zone   = inject(NgZone);

  // Edge Functions + anon key
  // (1) existente: envío por rol
  private functionUrlPorRol = 'https://swquydrhgbqepahokscj.functions.supabase.co/send-push-by-role';
  // (2) nueva: envío por usuario(s) — debe aceptar { userIds, title, body, data? }
  private functionUrlPorUsuario = 'https://swquydrhgbqepahokscj.functions.supabase.co/send-push-by-role';
  private anonKey = environment.supabaseKey;

  // Cold start support
  private appReady = false;
  private static readonly PENDING_ROUTE_KEY = 'pending_push_route';

  /** Llamar desde AppComponent cuando la app ya está lista para navegar */
  markAppReady() {
    this.appReady = true;
    const pending = localStorage.getItem(PushService.PENDING_ROUTE_KEY);
    if (pending) {
      localStorage.removeItem(PushService.PENDING_ROUTE_KEY);
      this.zone.run(() => this.router.navigateByUrl(pending).catch(() => {}));
    }
  }

  // Toast con botón opcional de navegación
  private async presentToast(
    title: string,
    body: string,
    duration = 6000,
    route?: string,
    buttonText: string = 'Abrir'
  ) {
    const t = await this.toast.create({
      message: `${title}${body ? ' — ' + body : ''}`,
      duration,
      position: 'top',
      buttons: route ? [{
        text: buttonText,
        handler: () => {
          this.zone.run(() => {
            this.router.navigateByUrl(route!).catch(err => console.warn('[Push][toast] nav error:', err));
          });
        }
      }] : []
    });
    await t.present();
  }

  async init() {
    console.log('[Push] init()');

    // Permisos push
    const perm = await PushNotifications.requestPermissions();
    console.log('[Push] permissions:', perm);
    if (perm.receive !== 'granted') {
      console.warn('[Push] NOT granted');
      return;
    }

    // Registrar FCM
    await PushNotifications.register();

    // Permisos LocalNotifications
    await LocalNotifications.requestPermissions();

    // Canal Android (si existe API en la plataforma)
    await LocalNotifications.createChannel?.({
      id: 'saosa_default',
      name: 'SAOSA',
      description: 'Notificaciones de SAOSA',
      importance: 5, // MAX
    });

    // === Listeners ===

    // Token
    PushNotifications.addListener('registration', (token) => {
      this._token = token.value;
      console.log('[Push] registration OK');
      console.log('[Push] Token FCM:', token.value);
    });

    PushNotifications.addListener('registrationError', (err) => {
      console.error('[Push] registrationError:', err);
    });

    // Notificación recibida con app en foreground:
    PushNotifications.addListener('pushNotificationReceived', async (notif: PushNotificationSchema) => {
      console.log('[Push] pushNotificationReceived (FG):', notif);
      const title = notif.title ?? 'Notificación';
      const body  = notif.body  ?? '';
      const route = (notif?.data as any)?.route || (notif?.data as any)?.url || '';

      // Toast con botón “Abrir” si hay ruta
      await this.presentToast(title, body, 4000, route, 'Abrir');

      // También generar notificación local "tappable"
      const id = Date.now() % 100000;
      await LocalNotifications.schedule({
        notifications: [{
          id,
          title,
          body,
          schedule: { at: new Date(Date.now() + 50) },
          channelId: 'saosa_default',
          extra: { route },
        }]
      });
    });

    // Tap sobre una notificación push (BG / cold start)
    PushNotifications.addListener('pushNotificationActionPerformed', (action: ActionPerformed) => {
      console.log('[Push] pushNotificationActionPerformed:', action);
      const data: any = action?.notification?.data ?? {};
      const route = (data.route || data.url || '').toString();
      if (!route) return;

      if (this.appReady) {
        this.zone.run(() => this.router.navigateByUrl(route).catch(err => console.warn('[Push] nav error:', err)));
      } else {
        localStorage.setItem(PushService.PENDING_ROUTE_KEY, route);
      }
    });

    // Tap sobre la notificación local creada en foreground
    LocalNotifications.addListener('localNotificationActionPerformed', (event) => {
      console.log('[Push] localNotificationActionPerformed:', event);
      const route = (event?.notification?.extra as any)?.route || '';
      if (!route) return;

      if (this.appReady) {
        this.zone.run(() => this.router.navigateByUrl(route).catch(err => console.warn('[Push] nav error:', err)));
      } else {
        localStorage.setItem(PushService.PENDING_ROUTE_KEY, route);
      }
    });
  }

  // ======= ENVÍOS =======

  /** Headers comunes para invocar Edge Functions protegidas con anon key */
  private buildHeaders(): HttpHeaders {
    return new HttpHeaders({
      'Authorization': `Bearer ${this.anonKey}`,
      'apikey': this.anonKey,
      'Content-Type': 'application/json',
    });
  }

  /** simple: solo título y body — por ROL (lo que ya tenías) */
  enviarPushPorRol(roles: string[], title: string, body: string) {
    const headers = this.buildHeaders();
    return this.http.post(this.functionUrlPorRol, { roles, title, body }, { headers });
  }

  /** extendida: incluye un link/ruta en data — por ROL */
  enviarPushPorRolConLink(
    roles: string[],
    title: string,
    body: string,
    link: string
  ) {
    const headers = this.buildHeaders();
    return this.http.post(this.functionUrlPorRol, {
      roles,
      title,
      body,
      data: { route: link } // el backend debe reenviar esto como data plano a FCM
    }, { headers });
  }

  /** NUEVO: enviar a UN usuario específico (por usuario_id de tu tabla usuarios) */
  enviarPushAUsuario(
    userId: number,
    title: string,
    body: string,
    data?: Record<string,string>
  ) {
    const headers = this.buildHeaders();
    return this.http.post(this.functionUrlPorUsuario, {
      userIds: [userId],
      title,
      body,
      data: data ?? {}
    }, { headers });
  }

  /** NUEVO: enviar a VARIOS usuarios específicos */
  enviarPushAUsuarios(
    userIds: number[],
    title: string,
    body: string,
    data?: Record<string,string>
  ) {
    const headers = this.buildHeaders();
    return this.http.post(this.functionUrlPorUsuario, {
      userIds,
      title,
      body,
      data: data ?? {}
    }, { headers });
  }
}
