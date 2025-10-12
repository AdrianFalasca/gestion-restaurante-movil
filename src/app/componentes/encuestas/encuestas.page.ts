import { Component, OnInit, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import {
  IonContent, IonRefresher, IonRefresherContent,
  IonList, IonCard, IonCardHeader, IonCardTitle, IonCardContent, IonToolbar,
  IonBadge, IonFab, IonButton, IonSegmentButton, IonSegment
} from '@ionic/angular/standalone';
import { EncuestaService } from 'src/app/servicios/encuestas-service';
import { NavbarComponent } from "../../comp-reutilizables/navbar/navbar.component";
import { Router } from '@angular/router';

@Component({
  selector: 'app-encuestas',
  standalone: true,
  imports: [
    IonSegment, IonSegmentButton,
    CommonModule,
    IonContent, IonRefresher, IonRefresherContent,
    IonList,
    IonCard, IonCardHeader, IonCardTitle, IonCardContent,
    IonBadge,
    NavbarComponent,
    IonFab, IonButton, IonToolbar
  ],
  templateUrl: './encuestas.page.html',
  styleUrls: ['./encuestas.page.scss']
})
export class EncuestasPage implements OnInit {
  private encuestasSrv = inject<EncuestaService>(EncuestaService);
  private router = inject(Router);

  isLoading = signal(true);
  encuestas = signal<any[]>([]);
  errorMsg = signal<string | null>(null);

  // Unificado: 'lista' | 'resultados'
  tab = signal<'lista' | 'resultados'>('lista');

  grafLoading = signal<boolean>(false);
  grafError   = signal<string | null>(null);

  private _volveriaKeys: string[] = [];
  hasVolveria() { return this._volveriaKeys.length > 0; }

  // instancias para destruir si hace falta re-render
  private charts: { pie?: any; bar?: any; line?: any } = {};

  ngOnInit() {
    this.cargar();
  }

  async cargar(event?: CustomEvent) {
    this.isLoading.set(true);
    this.errorMsg.set(null);
    try {
      const data = await this.encuestasSrv.listarEncuestas(50);
      const normalizadas = (data ?? []).map((e: any) => {
        const u = e?.usuarios ?? null;
        const nombre = u?.nombre ?? 'Usuario';
        const apellido = u?.apellido ? u.apellido : 'Anónimo';
        return { ...e, _displayName: `${nombre} ${apellido}` };
      });
      this.encuestas.set(normalizadas);
    } catch (e: any) {
      this.errorMsg.set(e?.message ?? 'Error al cargar encuestas');
    } finally {
      this.isLoading.set(false);
      (event?.target as any)?.complete?.();
    }
  }

  getStars(n: any): string {
    const valor = Math.max(0, Math.min(5, Number(n) || 0));
    return '⭐'.repeat(valor);
  }

  volver() {
    this.router.navigateByUrl('/home');
  }

  ////////////////////////////////////////////

  private async waitForResultsDom(): Promise<void> {
    // doble frame para asegurar canvas presente
    await new Promise<void>(r => requestAnimationFrame(() => r()));
    await new Promise<void>(r => requestAnimationFrame(() => r()));
  }

  setTabLista() { this.tab.set('lista'); }

  async setTabResultados() {
    if (this.tab() === 'resultados') return;
    this.tab.set('resultados');
    await this.waitForResultsDom();
    await this.renderCharts();
  }

  // evita “canvas already in use”
  private destroyCharts() {
    this.charts.pie?.destroy?.();
    this.charts.bar?.destroy?.();
    this.charts.line?.destroy?.();
    this.charts = {};
  }

  // obtener canvas
  private getCanvas(id: string): HTMLCanvasElement | null {
    return document.getElementById(id) as HTMLCanvasElement | null;
  }

  private async renderCharts() {
    try {
      this.grafLoading.set(true);
      this.grafError.set(null);

      const [volveria, barras, linea] = await Promise.all([
        this.encuestasSrv.distVolveria(),            // usa probabilidad_recomendar
        this.encuestasSrv.distSatisfaccion(),        // barras de 'satisfaccion'
        this.encuestasSrv.promedioSatisfaccionPorDia(14),
      ]);

      const { default: Chart } = await import('chart.js/auto');

      this.destroyCharts();

      // PIE (¿Volverías?)
      const pieKeys = Object.keys(volveria || {});
      this._volveriaKeys = pieKeys;
      const pieEl = this.getCanvas('chart_pie');

      if (pieKeys.length && pieEl) {
        const pieVals = pieKeys.map(k => (volveria as any)[k]);
        this.charts.pie = new Chart(pieEl, {
          type: 'pie',
          data: { labels: pieKeys, datasets: [{ data: pieVals }] }
        });
      }

      // BAR (distribución de satisfacción)
      const barEl = this.getCanvas('chart_bar');
      if (barEl) {
        this.charts.bar = new Chart(barEl, {
          type: 'bar',
          data: { labels: ['1','2','3','4','5'], datasets: [{ label: 'Respuestas', data: barras }] },
          options: { scales: { y: { beginAtZero: true, ticks: { precision: 0 } } } }
        });
      }

      // LINE (promedio diario de satisfacción)
      const lineEl = this.getCanvas('chart_line');
      if (lineEl) {
        this.charts.line = new Chart(lineEl, {
          type: 'line',
          data: { labels: linea.labels, datasets: [{ label: 'Promedio diario', data: linea.values }] }
        });
      }

    } catch (e: any) {
      console.error(e);
      this.grafError.set(e?.message ?? 'No se pudieron cargar los resultados');
    } finally {
      this.grafLoading.set(false);
    }
  }
}
