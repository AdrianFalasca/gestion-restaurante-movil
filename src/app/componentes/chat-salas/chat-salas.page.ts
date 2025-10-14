import { Component, OnInit, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { Router } from '@angular/router';
import { IonContent, IonList, IonItem, IonLabel, IonButton, IonCardContent, IonGrid } from '@ionic/angular/standalone';
import { SupabaseService } from 'src/app/servicios/supabase-service';
import { IonicModule } from '@ionic/angular';
import { NavbarComponent } from 'src/app/comp-reutilizables/navbar/navbar.component';

type Sala = { numero: number; ultimoTexto: string; ultimaHora: string; };

@Component({
  standalone: true,
  selector: 'app-chat-salas',
  imports: [CommonModule, IonicModule, NavbarComponent],
  templateUrl: './chat-salas.page.html'
})
export class ChatSalasPage implements OnInit {
  private sb = inject(SupabaseService);
  private router = inject(Router);
  salas = signal<Sala[]>([]);

  async ngOnInit() {
    const { data, error } = await this.sb.supabase
      .from('chat_mensajes')
      .select('numero_de_mesa, texto, created_at')
      .order('created_at', { ascending: false });
    if (error) return;

    const map = new Map<number, Sala>();
    (data ?? []).forEach((m: any) => {
      if (!map.has(m.numero_de_mesa)) {
        map.set(m.numero_de_mesa, {
          numero: m.numero_de_mesa,
          ultimoTexto: m.texto,
          ultimaHora: new Date(m.created_at).toLocaleTimeString('es-AR', { hour: '2-digit', minute: '2-digit' })
        });
      }
    });
    this.salas.set(Array.from(map.values()));

    console.log("this.salas ", this.salas().length > 0);
    
  }

  abrirChat(n: number) { this.router.navigate(['/chat/mesa', n]); }
}
