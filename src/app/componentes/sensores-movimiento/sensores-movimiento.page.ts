import { Component, OnInit, OnDestroy, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { IonContent, IonHeader, IonTitle, IonToolbar, IonCard, IonCardHeader } from '@ionic/angular/standalone';
import { Motion } from '@capacitor/motion';
import type { PluginListenerHandle } from '@capacitor/core';
import { IonicModule } from '@ionic/angular';
import { ToastService } from 'src/app/servicios/toast-service';
import { Chart, registerables } from 'chart.js';

Chart.register(...registerables);


@Component({
  selector: 'app-sensores-movimiento',
  templateUrl: './sensores-movimiento.page.html',
  styleUrls: ['./sensores-movimiento.page.scss'],
  standalone: true,
  imports: [IonCardHeader, IonCard, IonContent, IonHeader, IonTitle, IonToolbar, CommonModule, FormsModule, IonicModule]
})
export class SensoresMovimientoPage implements OnInit {


  accelChart: any;
  orientChart: any;

  accelX: number[] = [];
  accelY: number[] = [];
  accelZ: number[] = [];

  orientA: number[] = [];
  orientB: number[] = [];
  orientG: number[] = [];

  accelHandler: any;
  orientHandler: any;

  ngOnInit() {
    this.initCharts();
    this.iniciarSensores();
  }

  // ngOnDestroy() {
  //   this.accelHandler?.remove();
  //   this.orientHandler?.remove();
  // }

  initCharts() {
    const ctx1 = document.getElementById('accelChart') as HTMLCanvasElement;
    const ctx2 = document.getElementById('orientChart') as HTMLCanvasElement;

    this.accelChart = new Chart(ctx1, {
      type: 'line',
      data: {
        labels: Array(20).fill(''),
        datasets: [
          { label: 'X', data: this.accelX, borderColor: 'red', fill: false },
          { label: 'Y', data: this.accelY, borderColor: 'green', fill: false },
          { label: 'Z', data: this.accelZ, borderColor: 'blue', fill: false },
        ],
      },
      options: { animation: false, scales: { y: { min: -10, max: 10 } } },
    });

    this.orientChart = new Chart(ctx2, {
      type: 'line',
      data: {
        labels: Array(20).fill(''),
        datasets: [
          { label: 'Alpha', data: this.orientA, borderColor: 'orange', fill: false },
          { label: 'Beta', data: this.orientB, borderColor: 'purple', fill: false },
          { label: 'Gamma', data: this.orientG, borderColor: 'cyan', fill: false },
        ],
      },
      options: { animation: false, scales: { y: { min: -180, max: 180 } } },
    });
  }

  async iniciarSensores() {
    this.accelHandler = await Motion.addListener('accel', (event) => {
      this.updateChart(this.accelChart, this.accelX, event.acceleration.x ?? 0);
      this.updateChart(this.accelChart, this.accelY, event.acceleration.y ?? 0);
      this.updateChart(this.accelChart, this.accelZ, event.acceleration.z ?? 0);
      this.accelChart.update();
    });

    this.orientHandler = await Motion.addListener('orientation', (event) => {
      this.updateChart(this.orientChart, this.orientA, event.alpha ?? 0);
      this.updateChart(this.orientChart, this.orientB, event.beta ?? 0);
      this.updateChart(this.orientChart, this.orientG, event.gamma ?? 0);
      this.orientChart.update();
    });
  }

  updateChart(chart: Chart, arr: number[], value: number) {
    const maxPoints = 20;
    arr.push(value);
    if (arr.length > maxPoints) arr.shift();
    chart.data.datasets.forEach((d, i) => (d.data = [this.accelX, this.accelY, this.accelZ, this.orientA, this.orientB, this.orientG][i] || d.data));
  }
}