import { Component, OnInit, OnDestroy  } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { IonContent, IonHeader, IonTitle, IonToolbar, IonIcon, IonButton } from '@ionic/angular/standalone';
import { Motion } from '@capacitor/motion';

@Component({
  selector: 'app-direccion-test',
  templateUrl: './direccion-test.page.html',
  styleUrls: ['./direccion-test.page.scss'],
  standalone: true,
  imports: [IonButton, IonIcon, IonContent, IonHeader, IonTitle, IonToolbar, CommonModule, FormsModule]
})
export class DireccionTestPage implements OnInit {
  direction: string | null = null;
  private lastDirection: string | null = null;
  private lastChangeTime = 0;
  private delay = 1000; // 1 segundo

  ngOnInit() {
    Motion.addListener('accel', event => {
      const { x, y } = event.accelerationIncludingGravity || { x: 0, y: 0 };

      const now = Date.now();

      // Si pasó menos de 1 segundo desde el último cambio, no actualiza
      if (now - this.lastChangeTime < this.delay) return;

      let newDirection: string | null = null;

      // Sensibilidad del movimiento
      const threshold = 3;

      if (x > threshold) newDirection = '➡️';
      else if (x < -threshold) newDirection = '⬅️';
      else if (y > threshold) newDirection = '⬇️';
      else if (y < -threshold) newDirection = '⬆️';

      if (newDirection && newDirection !== this.lastDirection) {
        this.direction = newDirection;
        this.lastDirection = newDirection;
        this.lastChangeTime = now;
      }
    });
  }

  // ngOnDestroy() {
  //   Motion.removeAllListeners();
  // }
}