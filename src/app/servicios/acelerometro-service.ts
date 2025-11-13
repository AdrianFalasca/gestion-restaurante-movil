import { Injectable } from '@angular/core';
import { Motion } from '@capacitor/motion';
import type { PluginListenerHandle } from '@capacitor/core';

@Injectable({
  providedIn: 'root'
})
export class AcelerometroService {
  // accelHandler: PluginListenerHandle | undefined

  // async iniciarSensores() {
  private lastX = 0;
  private lastY = 0;
  private lastZ = 0;
  private shakeCount = 0;
  private lastShakeTime = 0;

  onMove: (direction: string) => void = () => {};

  async startListening() {
    await Motion.addListener('accel', (event) => {
      const { x, y, z } = event.accelerationIncludingGravity;

      const dx = x - this.lastX;
      const dy = y - this.lastY;
      const dz = z - this.lastZ;

      // Sensibilidad: ajustá este valor según tus pruebas
      const threshold = 3.5;

      if (Math.abs(dx) > threshold) {
        if (dx > 0) this.triggerMove('izquierda');
        else this.triggerMove('derecha');
      }

      if (Math.abs(dy) > threshold) {
        if (dy > 0) this.triggerMove('adelante');
        else this.triggerMove('atras');
      }

      // detectar movimiento repetido (shake)
      const magnitude = Math.sqrt(dx * dx + dy * dy + dz * dz);
      const now = Date.now();

      if (magnitude > 10) {
        if (now - this.lastShakeTime < 700) this.shakeCount++;
        else this.shakeCount = 1;

        this.lastShakeTime = now;

        if (this.shakeCount >= 3) {
          this.shakeCount = 0;
          this.triggerMove('reiniciar');
        }
      }

      this.lastX = x;
      this.lastY = y;
      this.lastZ = z;
    });
  }

  stopListening() {
    Motion.removeAllListeners();
  }

  private triggerMove(direction: string) {
    console.log('Movimiento detectado:', direction);
    this.onMove(direction);
  }
    
  //   try {
  //     // En Android, podrías necesitar solicitar permiso explícitamente
  //     // await DeviceMotionEvent.requestPermission();   // si fuese necesario

  //     this.accelHandler = await Motion.addListener('accel', (event) => {
  //       console.log('Acelerómetro → x:', event.acceleration.x,
  //         'y:', event.acceleration.y,
  //         'z:', event.acceleration.z);
  //     });

  //     // Si querés orientación/giroscopio:
  //     const orientationHandler = await Motion.addListener('orientation', (event) => {
  //       console.log('Orientación → alpha:', event.alpha,
  //         'beta:', event.beta,
  //         'gamma:', event.gamma);
  //     });

  //   } catch (err) {
  //     console.error('Error al iniciar sensores:', err);
  //   }
  // }

  // async detenerSensores() {
  //   if (this.accelHandler) {
  //     this.accelHandler.remove();
  //   }
  //   Motion.removeAllListeners();
  // }
}
