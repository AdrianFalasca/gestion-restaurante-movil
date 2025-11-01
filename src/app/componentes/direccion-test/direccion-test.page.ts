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
export class DireccionTestPage implements OnInit, OnDestroy {
direction: string = ''; // 'left' | 'right' | 'up' | 'down' | ''

  private motionListener: any;

  ngOnInit() {
    this.motionListener = Motion.addListener('accel', event => {
      const { x, y } = event.accelerationIncludingGravity;

      // Sensibilidad del movimiento
      const threshold = 3;

      if (x > threshold) {
        this.direction = 'left';
      } else if (x < -threshold) {
        this.direction = 'right';
      } else if (y > threshold) {
        this.direction = 'up';
      } else if (y < -threshold) {
        this.direction = 'down';
      } else {
        this.direction = '';
      }
      
    });
  }

  ngOnDestroy() {
    this.motionListener?.remove();
  }
}