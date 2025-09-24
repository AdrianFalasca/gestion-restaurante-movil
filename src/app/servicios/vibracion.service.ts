// src/app/core/services/vibration.service.ts
import { Injectable } from '@angular/core';
import { Haptics, ImpactStyle } from '@capacitor/haptics';
import { Capacitor } from '@capacitor/core';

@Injectable({ providedIn: 'root' })
export class VibrationService {
  private last = 0;
  private minGapMs = 350; // evita vibraciones repetidas muy seguidas

  private isNative(): boolean {
    return Capacitor.isNativePlatform();
  }

  private throttle(): boolean {
    const now = Date.now();
    if (now - this.last < this.minGapMs) return false;
    this.last = now;
    return true;
  }

  /** Vibración fuerte para errores */
  error() {
    if (!this.throttle()) return;
    if (this.isNative()) {
      Haptics.impact({ style: ImpactStyle.Heavy }).catch(() => {});
    }
  }
}
