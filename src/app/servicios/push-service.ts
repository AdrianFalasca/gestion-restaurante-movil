import { Injectable, inject, NgZone } from '@angular/core';
import { Router } from '@angular/router';
import {
  PushNotifications,
  PushNotificationSchema,
  ActionPerformed,
  Token,
} from '@capacitor/push-notifications';
import { LocalNotifications } from '@capacitor/local-notifications';
import { ToastController } from '@ionic/angular';
import { HttpClient, HttpHeaders } from '@angular/common/http';
import { environment } from 'src/environments/environment';
import { rolKey } from 'src/app/utils/roles';
import { Rol } from '../enums/enums';

// Push + Preferences
import { Preferences } from '@capacitor/preferences';
import { Capacitor } from '@capacitor/core';
import { UserPushTokensService } from 'src/app/servicios/user-push-tokens.service';



@Injectable({ providedIn: 'root' })
export class PushService {
  private _token: string | null = null;
  get token() { return this._token; }

  // helpers
  private toast  = inject(ToastController);
  private http   = inject(HttpClient);
  private router = inject(Router);
  private zone   = inject(NgZone);
  private pushSvc = inject(UserPushTokensService);


  // Edge Function URLs
  private functionUrlPorRol     = 'https://swquydrhgbqepahokscj.functions.supabase.co/send-push-by-role';
  private functionUrlPorUsuario = this.functionUrlPorRol;
  private anonKey = environment.supabaseKey;

  // Cold start / navegación diferida
  private appReady = false;
  private static readonly PENDING_ROUTE_KEY = 'pending_push_route';

  // Foreground early buffer
  private static readonly EARLY_FG_QUEUE = 'early_fg_queue';
  private channelReady = false;

  // Bandera para no duplicar listeners
  private listenersAttached = false;

  private registrationHooked = false;


  constructor() {
    // Adjuntamos listeners lo MÁS temprano posible (únicos)
    this.attachListenersEarly();
  }

  /** 🔑 Permite re-asegurar listeners tras login/logout, resume, etc. (idempotente) */
  public ensureListeners() {
    try {
      (this as any).attachListenersEarly();
      // opcional: no-op para evitar "No listeners found for event localNotificationReceived"
      LocalNotifications.addListener?.('localNotificationReceived', () => {});
      console.log('[Push] ensureListeners(): OK');
    } catch (e) {
      console.warn('[Push] ensureListeners() error:', e);
    }
  }

  /** Adjunta listeners UNA sola vez, independiente de permisos/register */
  private attachListenersEarly() {
    if (this.listenersAttached) return;
    this.listenersAttached = true;

    console.log('[Push] attaching listeners (FG/BG)');

    // === FOREGROUND (app visible) ===
    PushNotifications.addListener('pushNotificationReceived', async (notif: PushNotificationSchema) => {
      try { console.log('[Push][FG] RAW:', JSON.stringify(notif)); }
      catch { console.log('[Push][FG] RAW (obj):', notif); }

      const title = notif.title ?? (notif as any)?.data?.title ?? 'Notificación';
      const body  = notif.body  ?? (notif as any)?.data?.body  ?? '';
      const route = (notif as any)?.data?.route || (notif as any)?.data?.url || '';

      console.log('[Push][FG] parsed:', { title, body, route });

      // Si el canal aún no está listo, encolo y salgo (lo drenamos en init)
      if (!this.channelReady) {
        this.enqueueEarly(notif);
        console.log('[Push][FG] canal no listo: encolada para drenar luego');
        return;
      }

      await this.presentToast(title, body, 4000, route, 'Abrir');

      try {
        await LocalNotifications.schedule({
          notifications: [{
            id: Date.now() % 2147483647,
            title,
            body,
            channelId: 'saosa_default',
            extra: { route },
          }]
        });
        console.log('[Push][FG] LocalNotifications.schedule OK');
      } catch (e) {
        console.error('[Push][FG] LocalNotifications.schedule ERROR:', e);
      }
    });

    // === TAP PUSH (BG / cold start) ===
    PushNotifications.addListener('pushNotificationActionPerformed', (action: ActionPerformed) => {
      console.log('[Push][BG] actionPerformed:', action);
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

  /** Guardar un FG temprano para procesar luego */
  private enqueueEarly(notif: any) {
    try {
      const raw = localStorage.getItem(PushService.EARLY_FG_QUEUE);
      const q: Array<{ ts: number; notif: any }> = raw ? JSON.parse(raw) : [];
      q.push({ ts: Date.now(), notif });
      localStorage.setItem(PushService.EARLY_FG_QUEUE, JSON.stringify(q));
    } catch (e) {
      console.warn('[Push] enqueueEarly error:', e);
    }
  }

  /** Drena eventos de foreground que llegaron antes de crear el canal */
  private async drainEarlyQueue() {
    try {
      const raw = localStorage.getItem(PushService.EARLY_FG_QUEUE);
      if (!raw) return;

      const q: Array<{ ts: number; notif: any }> = JSON.parse(raw);
      if (!Array.isArray(q) || q.length === 0) return;

      console.log('[Push] Draining early FG queue:', q.length);

      for (const { notif } of q) {
        const title = notif?.title ?? notif?.data?.title ?? 'Notificación';
        const body  = notif?.body  ?? notif?.data?.body  ?? '';
        const route = notif?.data?.route || notif?.data?.url || '';

        await this.presentToast(title, body, 4000, route, 'Abrir');

        try {
          await LocalNotifications.schedule({
            notifications: [{
              id: Date.now() % 2147483647,
              title, body,
              channelId: 'saosa_default',
              extra: { route },
            }]
          });
          console.log('[Push] Drained -> LocalNotifications.schedule OK');
        } catch (e) {
          console.error('[Push] Drained -> schedule ERROR:', e);
        }
      }

      localStorage.removeItem(PushService.EARLY_FG_QUEUE);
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

    // 1) Permisos Push
    const perm = await PushNotifications.requestPermissions();
    console.log('[Push] permissions:', perm);
    if (perm.receive !== 'granted') {
      console.warn('[Push] NOT granted');
      return;
    }

    // 2) Listeners de registro (ponerlos ANTES de register)
    PushNotifications.addListener('registration', (token: Token) => {
      this._token = token.value;
      console.log('[Push] registration OK');
      console.log('[Push] Token FCM:', token.value);
    });

    PushNotifications.addListener('registrationError', (err) => {
      console.error('[Push] registrationError:', err);
    });

    // 3) Registrar FCM
    await PushNotifications.register();

    // 4) LocalNotifications: permisos + canal
    await LocalNotifications.requestPermissions();
    try {
      await LocalNotifications.createChannel?.({
        id: 'saosa_default',
        name: 'SAOSA',
        description: 'Notificaciones de SAOSA',
        importance: 5, // MAX
      });
      this.channelReady = true;
      console.log('[Push] Canal "saosa_default" listo');
    } catch (e) {
      console.warn('[Push] createChannel error:', e);
    }

    // 5) Procesa cualquier push que haya llegado ultra-temprano
    await this.drainEarlyQueue();
  }

  // ======= ENVÍOS =======

  private buildHeaders(): HttpHeaders {
    return new HttpHeaders({
      'Authorization': `Bearer ${this.anonKey}`,
      'apikey': this.anonKey,
      'Content-Type': 'application/json',
    });
  }

  enviarPushPorRol(roles: string[], title: string, body: string) {
    return this.http.post(this.functionUrlPorRol, { roles, title, body }, { headers: this.buildHeaders() });
  }

  enviarPushPorRolConLink(roles: string[], title: string, body: string, link: string) {
    return this.http.post(this.functionUrlPorRol, {
      roles, title, body, data: { route: link }
    }, { headers: this.buildHeaders() });
  }

  enviarPushAUsuario(userId: number, title: string, body: string, data?: Record<string,string>) {
    return this.http.post(this.functionUrlPorUsuario, {
      userIds: [userId], title, body, data: data ?? {}
    }, { headers: this.buildHeaders() });
  }

  enviarPushAUsuarios(userIds: number[], title: string, body: string, data?: Record<string,string>) {
    return this.http.post(this.functionUrlPorUsuario, {
      userIds, title, body, data: data ?? {}
    }, { headers: this.buildHeaders() });
  }

    async guardarPushToken(rol?: Rol, usuarioId?: number) {
    const rk = rolKey(rol);
    if (!rk || !usuarioId) return;

    // Solo nativo (Android/iOS)
    const isNative =
      typeof (Capacitor as any).isNativePlatform === 'function'
        ? (Capacitor as any).isNativePlatform()
        : Capacitor.getPlatform() !== 'web';
    if (!isNative) return;

    // 0) Guardar SIEMPRE el estado actual para que el listener lo lea “fresco”
    await Preferences.set({ key: 'push_rol', value: rk });
    await Preferences.set({ key: 'push_uid', value: String(usuarioId) });

    // 1) Si ya hay token en el device → reemplazar fila por token (delete+insert)
    const storedToken = (await Preferences.get({ key: 'push_token' })).value;
    if (storedToken) {
      await this.pushSvc.replaceByToken(rk, storedToken, usuarioId);
      console.log('[Push] replaceByToken con token existente OK');
      return;
    }

    // 2) No hay token → registrarse y, cuando llegue, reemplazar por token
    this.ensureListeners(); // garantía de listeners de FG/BG

    if (!this.registrationHooked) {
      PushNotifications.addListener('registration', async ({ value }) => {
        try {
          // 🔑 LEER SIEMPRE LOS VALORES ACTUALES (evita rol/uid viejos por closure)
          const rkNow = (await Preferences.get({ key: 'push_rol' })).value ?? '';
          const uidRaw = (await Preferences.get({ key: 'push_uid' })).value ?? '';
          const uidNow = Number(uidRaw);

          // Guardar token para próximos logins
          await Preferences.set({ key: 'push_token', value });

          // Reemplazar fila con el estado actual
          await this.pushSvc.replaceByToken(rkNow, value, uidNow);
          console.log('[Push] registration + replaceByToken OK (fresh prefs)', { rkNow, uidNow });
        } catch (e) {
          console.error('[Push] registration handler error:', e);
        }
      });

      PushNotifications.addListener('registrationError', (err) => {
        console.error('[Push] registrationError:', err);
      });

      this.registrationHooked = true;
    }

    const perm = await PushNotifications.requestPermissions();
    if (perm.receive !== 'granted') {
      console.warn('[Push] Permiso NO concedido');
      return;
    }


    await PushNotifications.register();

    // segunda garantía por si el WebView cambió de estado durante register()
    this.ensureListeners();
  }
}