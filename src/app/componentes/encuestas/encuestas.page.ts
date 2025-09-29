import { Component, OnInit, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import {
  IonContent, IonRefresher, IonRefresherContent,
  IonList, IonItem, IonLabel, IonSpinner,
  IonCard, IonCardHeader, IonCardTitle, IonCardContent,
  IonBadge, IonIcon, IonFab, IonFabButton, IonButton
} from '@ionic/angular/standalone';
import { EncuestaService } from 'src/app/servicios/encuestas-service';
import { NavbarComponent } from "../../comp-reutilizables/navbar/navbar.component";
import { Router } from '@angular/router';

@Component({
  selector: 'app-encuestas',
  standalone: true,
  imports: [
    CommonModule,
    IonContent, IonRefresher, IonRefresherContent,
    IonList,
    IonCard, IonCardHeader, IonCardTitle, IonCardContent,
    IonBadge,
    NavbarComponent,
    IonFab, IonButton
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
}
