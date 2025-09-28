import { Component, OnInit, OnDestroy, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { ActivatedRoute, Router } from '@angular/router';
import { IonModal,IonContent, IonButton, IonCard, IonCardHeader, IonCardTitle, IonCardContent, IonImg } from '@ionic/angular/standalone';
import { ProductoService } from 'src/app/servicios/producto-service';
import { MesasService } from 'src/app/servicios/mesas-service';
import { SaosaSpinnerComponent } from '../saosa-spinner/saosa-spinner.component';

@Component({
  standalone: true,
  selector: 'app-mesa-cliente',
  imports: [CommonModule, SaosaSpinnerComponent, IonContent, IonButton, IonCard, IonCardHeader, IonCardTitle, IonCardContent, IonImg],
  templateUrl: './mesa-cliente.page.html',
  styleUrls: ['./mesa-cliente.page.scss']
})
export class MesaClientePage implements OnInit, OnDestroy {
  private route = inject(ActivatedRoute);
  private router = inject(Router);
  private productosSrv = inject(ProductoService);
  private mesasSrv = inject(MesasService);

  numero = signal<number | null>(null);
  productos = signal<any[]>([]);
  puedeChatear = signal(false);
  cargando = signal(true);

  async ngOnInit() {
    try {
      const n = Number(this.route.snapshot.paramMap.get('numero'));
      if (!n) throw new Error('QR inválido: mesa no detectada');
      this.numero.set(n);

      /*const ok = await this.mesasSrv.esMiMesaAsignada(n);
      this.puedeChatear.set(ok);*/
      

      const data = await this.productosSrv.listarTodosConFotos();
      this.productos.set(data);
    } catch (e) {
      console.error(e);
    
    } finally {
      this.cargando.set(false);
    }
  }

  ngOnDestroy() {}

  irAlChat() {
    const n = this.numero();
    if (!n) return;
    this.router.navigate(['/chat/mesa', n]);
  }
}
