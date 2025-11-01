import { Injectable } from '@angular/core';
import { Motion } from '@capacitor/motion';
import type { PluginListenerHandle } from '@capacitor/core';

@Injectable({
  providedIn: 'root'
})
export class AcelerometroService {
  accelHandler: PluginListenerHandle | undefined

  async iniciarSensores() {
    
    try {
      // En Android, podrías necesitar solicitar permiso explícitamente
      // await DeviceMotionEvent.requestPermission();   // si fuese necesario

      this.accelHandler = await Motion.addListener('accel', (event) => {
        console.log('Acelerómetro → x:', event.acceleration.x,
          'y:', event.acceleration.y,
          'z:', event.acceleration.z);
      });

      // Si querés orientación/giroscopio:
      const orientationHandler = await Motion.addListener('orientation', (event) => {
        console.log('Orientación → alpha:', event.alpha,
          'beta:', event.beta,
          'gamma:', event.gamma);
      });

    } catch (err) {
      console.error('Error al iniciar sensores:', err);
    }
  }

  async detenerSensores() {
    if (this.accelHandler) {
      this.accelHandler.remove();
    }
    Motion.removeAllListeners();
  }
}
