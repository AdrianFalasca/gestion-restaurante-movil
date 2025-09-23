import { Injectable, inject } from '@angular/core';
import {
  PushNotifications,
  PushNotificationSchema,
  ActionPerformed,
} from '@capacitor/push-notifications';
import { ToastController } from '@ionic/angular';
import { HttpClient, HttpHeaders } from '@angular/common/http';           // 👈 NUEVO
import { environment } from 'src/environments/environment';                // 👈 NUEVO

@Injectable({ providedIn: 'root' })
export class PushService {
  private _token: string | null = null;
  get token() { return this._token; }

  // helpers UI
  private toast = inject(ToastController);
  private http = inject(HttpClient);                                       // 👈 NUEVO

  // URL de la Edge Function y anon key
  private functionUrl = 'https://swquydrhgbqepahokscj.functions.supabase.co/send-push-by-role'; // 👈 NUEVO
  private anonKey = environment.supabaseKey;                               // 👈 NUEVO (frontend-safe)

  private async presentToast(title: string, body: string) {
    const t = await this.toast.create({
      message: `${title}${body ? ' — ' + body : ''}`,
      duration: 3000,
      position: 'top'
    });
    await t.present();
  }

  async init() {
    console.log('[Push] init()');

    // 1) Permisos (Android 13+)
    const perm = await PushNotifications.requestPermissions();
    console.log('[Push] permissions:', perm);
    if (perm.receive !== 'granted') {
      console.warn('[Push] NOT granted');
      return;
    }

    // 2) Registrar en FCM (devuelve token)
    console.log('[Push] calling register()');
    await PushNotifications.register();

    // 3) Listeners
    PushNotifications.addListener('registration', (token) => {
      this._token = token.value;
      console.log('[Push] registration OK');
      console.log('[Push] Token FCM:', token.value);
    });

    PushNotifications.addListener('registrationError', (err) => {
      console.error('[Push] registrationError:', err);
    });

    // Foreground: mostrar algo cuando llega push
    PushNotifications.addListener('pushNotificationReceived', async (notif: PushNotificationSchema) => {
      console.log('[Push] pushNotificationReceived:', notif);
      const title = notif.title ?? 'Notificación';
      const body  = notif.body  ?? '';
      await this.presentToast(title, body);
    });

    PushNotifications.addListener('pushNotificationActionPerformed', (action: ActionPerformed) => {
      console.log('[Push] pushNotificationActionPerformed:', action);
    });
  }

  /** 👇 NUEVO: invoca la Edge Function para enviar push a roles */
  enviarPushPorRol(roles: string[], title: string, body: string) {
    const headers = new HttpHeaders({
      'Authorization': `Bearer ${this.anonKey}`,
      'apikey': this.anonKey,
      'Content-Type': 'application/json',
    });
    return this.http.post(this.functionUrl, { roles, title, body }, { headers });
  }
}
