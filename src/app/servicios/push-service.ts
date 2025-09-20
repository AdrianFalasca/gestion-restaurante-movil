import { Injectable } from '@angular/core';
import {
  PushNotifications,
  PushNotificationSchema,
  ActionPerformed,
} from '@capacitor/push-notifications';

@Injectable({ providedIn: 'root' })
export class PushService {
  private _token: string | null = null;
  get token() { return this._token; }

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
      // TODO: acá después lo guardamos en Supabase
    });

    PushNotifications.addListener('registrationError', (err) => {
      console.error('[Push] registrationError:', err);
    });

    PushNotifications.addListener('pushNotificationReceived', (notif: PushNotificationSchema) => {
      console.log('[Push] pushNotificationReceived:', notif);
    });

    PushNotifications.addListener('pushNotificationActionPerformed', (action: ActionPerformed) => {
      console.log('[Push] pushNotificationActionPerformed:', action);
    });
  }
}
