import { bootstrapApplication } from '@angular/platform-browser';
import { RouteReuseStrategy, provideRouter, withPreloading, PreloadAllModules } from '@angular/router';
import { IonicRouteStrategy, provideIonicAngular } from '@ionic/angular/standalone';
import { routes } from './app/app.routes';
import { AppComponent } from './app/app.component';
import { provideHttpClient } from '@angular/common/http';

// 👇 MUY IMPORTANTE: listener temprano (antes del bootstrap)
import { PushNotifications } from '@capacitor/push-notifications';

PushNotifications.addListener('pushNotificationReceived', (notif) => {
  try { console.log('[Early FG] RAW:', JSON.stringify(notif)); }
  catch { console.log('[Early FG] RAW (obj):', notif); }

  // Cola por si Angular todavía no está listo
  try {
    const key = 'early_fg_queue';
    const q = JSON.parse(localStorage.getItem(key) || '[]');
    q.push({ ts: Date.now(), notif });
    localStorage.setItem(key, JSON.stringify(q));
  } catch (e) {
    console.warn('[Early FG] queue error:', e);
  }
});

bootstrapApplication(AppComponent, {
  providers: [
    { provide: RouteReuseStrategy, useClass: IonicRouteStrategy },
    provideIonicAngular(),
    provideRouter(routes, withPreloading(PreloadAllModules)),
    provideHttpClient(),
  ],
});
