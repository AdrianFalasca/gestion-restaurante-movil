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
  private toast  = inject(ToastController);
  private http   = inject(HttpClient);
  private router = inject(Router);
  private zone   = inject(NgZone);

  // Edge Function URLs
  private functionUrlPorRol     = 'https://swquydrhgbqepahokscj.functions.supabase.co/send-push-by-role';
  private functionUrlPorUsuario = this.functionUrlPorRol;
  private anonKey = environment.supabaseKey;

  // Cold start
  private appReady = false;
  private static readonly PENDING_ROUTE_KEY = 'pending_push_route';

  // Bandera para no duplicar listeners
  private listenersAttached = false;

  constructor() {
    // Adjuntamos listeners lo MÁS temprano posible
    this.attachListenersEarly();
  }

  /** Adjunta listeners UNA sola vez, independiente de permisos/register */
  private attachListenersEarly() {
    if (this.listenersAttached) return;
    this.listenersAttached = true;

    console.log('[Push] attaching listeners (FG/BG)');

    // === FOREGROUND (app visible) ===
    PushNotifications.addListener('pushNotificationReceived', async (notif: PushNotificationSchema) => {
      // Log legible del payload
      try { console.log('[Push][FG] RAW:', JSON.stringify(notif)); }
      catch { console.log('[Push][FG] RAW (obj):', notif); }

      const title = notif.title ?? (notif as any)?.data?.title ?? 'Notificación';
      const body  = notif.body  ?? (notif as any)?.data?.body  ?? '';
      const route = (notif as any)?.data?.route || (notif as any)?.data?.url || '';

      console.log('[Push][FG] parsed:', { title, body, route });

      // Toast + notificación local "tappable"
      await this.presentToast(title, body, 4000, route, 'Abrir');

      await LocalNotifications.schedule({
        notifications: [{
          id: Date.now() % 2147483647,
          title,
          body,
          channelId: 'saosa_default',
          extra: { route },
        }]
      });
    });

    // === TAP PUSH (BG / cold start) ===
    PushNotifications.addListener('pushNotificationActionPerformed', (action: ActionPerformed) => {
      console.log('[Push][BG]', action);
      const data: any = action?.notification?.data ?? {};
      const route = (data.route || data.url || '').toString();
      if (!route) return;

      if (this.appReady) {
        this.zone.run(() =>
          this.router.navigateByUrl(route).catch(err => console.warn('[Push] nav error:', err))
        );
      } else {
        localStorage.setItem(PushService.PENDING_ROUTE_KEY, route);
      }
    });

    // === TAP LOCAL (creada en FG) ===
    LocalNotifications.addListener('localNotificationActionPerformed', (event) => {
      console.log('[Push][LocalTap]', event);
      const route = (event?.notification?.extra as any)?.route || '';
      if (!route) return;

      if (this.appReady) {
        this.zone.run(() =>
          this.router.navigateByUrl(route).catch(err => console.warn('[Push] nav error:', err))
        );
      } else {
        localStorage.setItem(PushService.PENDING_ROUTE_KEY, route);
      }
    });
  }

  /** Drena eventos de foreground que pudieron llegar ANTES del bootstrap de Angular */
  private drainEarlyQueue() {
    const key = 'early_fg_queue';
    try {
      const raw = localStorage.getItem(key);
      if (!raw) return;

      const q: Array<{ ts: number; notif: any }> = JSON.parse(raw);
      if (!Array.isArray(q) || q.length === 0) return;

      console.log('[Push] Draining early FG queue:', q.length);

      q.forEach(async ({ notif }) => {
        const title = notif?.title ?? notif?.data?.title ?? 'Notificación';
        const body  = notif?.body  ?? notif?.data?.body  ?? '';
        const route = notif?.data?.route || notif?.data?.url || '';

        await this.presentToast(title, body, 4000, route, 'Abrir');

        await LocalNotifications.schedule({
          notifications: [{
            id: Date.now() % 2147483647,
            title, body,
            channelId: 'saosa_default',
            extra: { route },
          }]
        });
      });

      localStorage.removeItem(key);
    } catch (e) {
      console.warn('[Push] drainEarlyQueue error:', e);
    }
  }

  /** Llamar desde AppComponent cuando la app ya está lista para navegar */
  markAppReady() {
    this.appReady = true;

    const pending = localStorage.getItem(PushService.PENDING_ROUTE_KEY);
    if (pending) {
      localStorage.removeItem(PushService.PENDING_ROUTE_KEY);
      this.zone.run(() =>
        this.router.navigateByUrl(pending).catch(() => {})
      );
    }

    // Por si llegó algo ultra-temprano
    this.drainEarlyQueue();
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

  // === Init: permisos, registro FCM y canal ===
  async init() {
    console.log('[Push] init()');

    const perm = await PushNotifications.requestPermissions();
    console.log('[Push] permissions:', perm);
    if (perm.receive !== 'granted') {
      console.warn('[Push] NOT granted');
      return;
    }

    // 👇 REGISTRAR estos listeners ANTES de register()
    PushNotifications.addListener('registration', (token) => {
      this._token = token.value;
      console.log('[Push] registration OK');
      console.log('[Push] Token FCM:', token.value);
    });

    PushNotifications.addListener('registrationError', (err) => {
      console.error('[Push] registrationError:', err);
    });

    await PushNotifications.register();

    await LocalNotifications.requestPermissions();

    await LocalNotifications.createChannel?.({
      id: 'saosa_default',
      name: 'SAOSA',
      description: 'Notificaciones de SAOSA',
      importance: 5, // MAX
    });

    // Procesa cualquier push que haya llegado ultra-temprano
    this.drainEarlyQueue();
  }

  // ======= ENVÍOS =======

  /** Headers comunes para invocar Edge Functions protegidas con anon key */
  private buildHeaders(): HttpHeaders {
    return new HttpHeaders({
      'Authorization': `Bearer ${this.anonKey}`, // estás deployeando con --no-verify-jwt
      'apikey': this.anonKey,
      'Content-Type': 'application/json',
    });
  }

  /** simple: solo título y body — por ROL */
  enviarPushPorRol(roles: string[], title: string, body: string) {
    return this.http.post(this.functionUrlPorRol, { roles, title, body }, { headers: this.buildHeaders() });
  }

  /** extendida: incluye un link/ruta en data — por ROL */
  enviarPushPorRolConLink(
    roles: string[],
    title: string,
    body: string,
    link: string
  ) {
    return this.http.post(this.functionUrlPorRol, {
      roles,
      title,
      body,
      data: { route: link } // el backend lo reenvía como data (strings)
    }, { headers: this.buildHeaders() });
  }

  /** enviar a UN usuario específico (por usuario_id) */
  enviarPushAUsuario(
    userId: number,
    title: string,
    body: string,
    data?: Record<string,string>
  ) {
    return this.http.post(this.functionUrlPorUsuario, {
      userIds: [userId],
      title,
      body,
      data: data ?? {}
    }, { headers: this.buildHeaders() });
  }

  /** enviar a VARIOS usuarios específicos */
  enviarPushAUsuarios(
    userIds: number[],
    title: string,
    body: string,
    data?: Record<string,string>
  ) {
    return this.http.post(this.functionUrlPorUsuario, {
      userIds,
      title,
      body,
      data: data ?? {}
    }, { headers: this.buildHeaders() });
  }
}
