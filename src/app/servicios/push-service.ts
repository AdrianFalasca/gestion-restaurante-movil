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
    // Antes encolábamos rutas; ya no navegamos por route sino que abrimos Browser por URL directa.
  }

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
      const url   = (notif as any)?.data?.url || '';

      console.log('[Push][FG] parsed:', { title, body, url });

      // Si aún no hay canal, encolamos para drenar luego
      if (!this.channelReady) {
        this.enqueueEarly(notif);
        console.log('[Push][FG] canal no listo: encolada para drenar luego');
        return;
      }

      if (url) this.setLastFacturaUrl(url);

      // Toast con botón "Descargar" que abre el PDF (sin navegar dentro de la app)
      await this.presentToast(title, body || 'Factura disponible', 6000, url, 'Descargar');

      // Dejar además una notificación local con el mismo URL para que quede en el panel
      try {
        await LocalNotifications.schedule({
          notifications: [{
            id: Date.now() % 2147483647,
            title,
            body,
            channelId: 'saosa_default',
            extra: { url },
          }]
        });
        console.log('[Push][FG] LocalNotifications.schedule OK');
      } catch (e) {
        console.error('[Push][FG] LocalNotifications.schedule ERROR:', e);
      }
    });

    // === TAP PUSH (BG / cold start) ===
    PushNotifications.addListener('pushNotificationActionPerformed', async (action: ActionPerformed) => {
      console.log('[Push][BG] actionPerformed:', action);
      const data: any = action?.notification?.data ?? {};
      const url = (data.url || '').toString();  // 👈 usamos el enlace directo
      if (!url) return;

      this.setLastFacturaUrl(url);
      // Abrir navegador del sistema → dispara descarga inmediata (porque viene con ?download=)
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
        const url   = notif?.data?.url || '';

        if (url) this.setLastFacturaUrl(url);

        await this.presentToast(title, body || 'Factura disponible', 6000, url, 'Descargar');

        try {
          await LocalNotifications.schedule({
            notifications: [{
              id: Date.now() % 2147483647,
              title, body,
              channelId: 'saosa_default',
              extra: { url },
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

  // Toast con botón opcional que abre URL en navegador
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
      roles, title, body, data: { url: link } // 👈 si querés mandar un link genérico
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

  // Envío para factura: manda enlace DIRECTO de descarga (con ?download=)
  enviarPushDescargaFactura(userId: number, urlFactura: string) {
    return this.enviarPushAUsuario(
      userId,
      'Factura disponible',
      'Tocá para descargar ahora.',
      { url: urlFactura }
    );
  }
}
