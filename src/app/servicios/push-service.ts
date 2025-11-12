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
import { Browser } from '@capacitor/browser';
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

  // === Keys de almacenamiento ===
  private static readonly EARLY_FG_QUEUE = 'early_fg_queue';
  private static readonly LAST_FACTURA_URL = 'last_factura_url';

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

  // Estado canal / listeners
  private channelReady = false;
  private listenersAttached = false;

  // Compatibilidad con AppComponent
  private appReady = false;
  public markAppReady() {
    this.appReady = true;
    // ya no navegamos por route sino que abrimos Browser por URL directa.
  }

  private registrationHooked = false;

  constructor() {
    // Adjuntamos listeners lo más temprano posible (idempotente)
    this.attachListenersEarly();
  }

  /** Permite re-asegurar listeners tras login/logout, resume, etc. (idempotente) */
  public ensureListeners() {
    try {
      (this as any).attachListenersEarly();
      // no-op para evitar warning en algunos dispositivos
      LocalNotifications.addListener?.('localNotificationReceived', () => {});
      console.log('[Push] ensureListeners(): OK');
    } catch (e) {
      console.warn('[Push] ensureListeners() error:', e);
    }
  }

  // ======= Storage helpers para la factura =======
  private setLastFacturaUrl(url: string) {
    try { localStorage.setItem(PushService.LAST_FACTURA_URL, url); } catch {}
  }
  public peekLastFacturaUrl(): string | null {
    try { return localStorage.getItem(PushService.LAST_FACTURA_URL); } catch { return null; }
  }
  public clearLastFacturaUrl() {
    try { localStorage.removeItem(PushService.LAST_FACTURA_URL); } catch {}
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
      const data  = (notif as any)?.data ?? {};
      const url   = (data?.url || '').toString();
      const kind  = (data?.kind || '').toString();
      const esFactura = kind === 'factura' || !!url;

      // Si aún no hay canal, encolamos para drenar luego
      if (!this.channelReady) {
        this.enqueueEarly(notif);
        console.log('[Push][FG] canal no listo: encolada para drenar luego');
        return;
      }

      // Guardamos el link si vino (sirve para taps)
      if (url) this.setLastFacturaUrl(url);

      // 👉 Factura: notificación del sistema (sin toast)
      if (esFactura) {
        await this.showSystemNotification(title, body || 'Factura disponible para descargar', url || undefined);
        return;
      }

      // 👉 Todas las demás: también notificación del sistema (sin toast)
      await this.showSystemNotification(title, body, url || undefined);
    });

    // === TAP PUSH (BG / cold start) ===
    PushNotifications.addListener('pushNotificationActionPerformed', async (action: ActionPerformed) => {
      console.log('[Push][BG] actionPerformed:', action);
      const data: any = action?.notification?.data ?? {};
      const url = (data.url || '').toString();  // enlace directo (idealmente con ?download=)
      if (!url) return;

      this.setLastFacturaUrl(url);
      try { await Browser.open({ url }); } catch (e) { console.warn('[Push] Browser.open error:', e); }
    });

    // === TAP en notificación local ===
    LocalNotifications.addListener('localNotificationActionPerformed', async (event) => {
      console.log('[Push][LocalTap]', event);
      const url = (event?.notification?.extra as any)?.url || '';
      if (!url) return;

      this.setLastFacturaUrl(url);
      try { await Browser.open({ url }); } catch (e) { console.warn('[Push] Browser.open error:', e); }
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
        const data  = notif?.data ?? {};
        const url   = (data?.url || '').toString();
        const kind  = (data?.kind || '').toString();
        const esFactura = kind === 'factura' || !!url;

        if (url) this.setLastFacturaUrl(url);

        if (esFactura) {
          // Factura: notificación del sistema (sin toast)
          await LocalNotifications.schedule({
            notifications: [{
              id: Date.now() % 2147483647,
              title,
              body: body || 'Factura disponible para descargar',
              channelId: 'saosa_default',
              extra: { url },
            }]
          });
          continue;
        }

        // Todas las demás: notificación del sistema
        await this.showSystemNotification(title, body, url || undefined);
      }

      localStorage.removeItem(PushService.EARLY_FG_QUEUE);
    } catch (e) {
      console.warn('[Push] drainEarlyQueue error:', e);
    }
  }

  // Toast con botón opcional que abre URL en navegador (queda para otros flujos que no sean push)
  private async presentToast(
    title: string,
    body: string,
    duration = 6000,
    url?: string,
    buttonText: string = 'Abrir'
  ) {
    const t = await this.toast.create({
      message: `${title}${body ? ' — ' + body : ''}`,
      duration,
      position: 'top',
      buttons: url ? [{
        text: buttonText,
        handler: async () => {
          try { await Browser.open({ url: url! }); } catch (e) { console.warn('[Push][toast] Browser.open error:', e); }
        }
      }] : []
    });
    await t.present();
  }

  // Notificación del sistema (LocalNotifications) — se usa para TODAS las push en foreground
  private async showSystemNotification(title: string, body: string, url?: string) {
    try {
      await LocalNotifications.schedule({
        notifications: [{
          id: Date.now() % 2147483647,
          title,
          body: body || '',
          channelId: 'saosa_default',
          extra: url ? { url } : {}
        }]
      });
      console.log('[Push][FG] LocalNotifications OK');
    } catch (e) {
      console.error('[Push][FG] LocalNotifications ERROR:', e);
    }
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
      roles, title, body, data: { url: link } // link genérico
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

  // Envío para factura: agrega kind=factura y manda enlace DIRECTO de descarga
  enviarPushDescargaFactura(userId: number, urlFactura: string) {
    return this.enviarPushAUsuario(
      userId,
      'Factura disponible',
      'Tocá para descargar ahora.',
      { url: urlFactura, kind: 'factura' }
    );
  }
}
