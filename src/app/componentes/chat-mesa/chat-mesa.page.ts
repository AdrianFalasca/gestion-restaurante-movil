import { Component, OnDestroy, ViewChild, OnInit, inject, signal } from '@angular/core';
import { CommonModule, formatDate } from '@angular/common';
import { ActivatedRoute } from '@angular/router';
import { FormsModule } from '@angular/forms';
import { IonContent, IonItem, IonInput, IonButton, IonList, IonFooter, IonToolbar } from '@ionic/angular/standalone';
import { ChatService, ChatMensaje } from 'src/app/servicios/chat.service';
import { AuthService } from 'src/app/servicios/auth-service';
import { PushService } from 'src/app/servicios/push-service';
import { SupabaseService } from 'src/app/servicios/supabase-service';
import { ToastComponent } from 'src/app/comp-reutilizables/toast/toast.component'; 
import '@angular/common/locales/global/es-AR';
import { NavbarComponent } from 'src/app/comp-reutilizables/navbar/navbar.component';
import { SaosaSpinnerComponent } from '../saosa-spinner/saosa-spinner.component';

@Component({
  standalone: true,
  selector: 'app-chat-mesa',
  imports: [CommonModule, FormsModule, ToastComponent,  IonFooter, IonToolbar, IonContent,
     IonItem, IonInput, IonButton, NavbarComponent, SaosaSpinnerComponent],
  templateUrl: './chat-mesa.page.html',
  styleUrls: ['./chat-mesa.page.scss']
})
export class ChatMesaPage implements OnInit, OnDestroy {
  @ViewChild(IonContent) content!: IonContent;
  private route = inject(ActivatedRoute);
  private chat = inject(ChatService);
  public auth = inject(AuthService);
  private push = inject(PushService);
  private sb = inject(SupabaseService);
  //private tokens = inject(UserPushTokensService);

  public miUid = signal<string | null>(null);
  numero!: number;
  mensajes = signal<ChatMensaje[]>([]);
  texto = '';
  sub: any;

  cargando = true
  

  
 // Toast:
  toasts: { id: number; mensaje: string; tipo: 'success' | 'danger' | 'info'; duracion: number }[] = [];
  private nextId = 0;


 // ---------------------- TOAST ----------------------
  mostrarToast(mensaje: string, tipo: 'success' | 'danger' | 'info' = 'info') {
    const id = this.nextId++;
    this.toasts.push({ id, mensaje, tipo, duracion: 3000 });

    // limpiar cuando desaparezca
    setTimeout(() => {
      this.toasts = this.toasts.filter(t => t.id !== id);
    }, 3000);
  }

  
  perfil: ChatMensaje['autor_perfil'] = 'cliente';

    private scrollBottomSoon() {
    setTimeout(() => this.content?.scrollToBottom(250), 0);
  }

  async ngOnInit() {
    
    const rol = this.auth.usuarioActual?.rol;
    this.perfil = (rol === 'mozo') ? 'mozo' : 'cliente';

    this.numero = Number(this.route.snapshot.paramMap.get('numero'));

    try{ const historicos = await this.chat.listarMensajes(this.numero);
    this.mensajes.set(historicos);
     this.scrollBottomSoon();  

    this.sub = this.chat.onMensajeNuevo(this.numero, (m) => {
      this.mensajes.update(arr => [...arr, m]);
      this.scrollBottomSoon(); 
     
    });
  } catch(e){
    console.error(e);
  }finally {
    this.cargando = false;
  }
  }

  ngOnDestroy() {
    this.sub?.unsubscribe?.();
  }

  async enviar() {
    const txt = this.texto.trim();
    if (!txt) return;
    const user = (await this.sb.supabase.auth.getUser()).data.user!;
    const uid = user?.id;
    const displayName = `${this.auth?.usuarioActual?.nombre ?? ''} ${this.auth?.usuarioActual?.apellido ?? ''}`.trim();

 

    await this.chat.enviarMensaje(
      this.numero,
      this.perfil,
      txt,
      displayName
    );
    this.texto = '';
    this.scrollBottomSoon();   

    // Push a mozos cuando escribe el cliente
    const hora = formatDate(new Date(), 'HH:mm', 'es-AR');
    if (this.perfil === 'cliente') {
      this.push.enviarPushPorRol(
        ['mozo'],
        `Consulta en Mesa ${this.numero}`,
        `${this.auth.usuarioActual?.nombre} ${this.auth.usuarioActual?.apellido} · ${hora}`,
        
      ).subscribe({
        next: () => this.mostrarToast('Notificación enviada a mozos ', 'success'),
        error: () => this.mostrarToast('No se pudo enviar la notificación a mozos', 'danger'),
      });
    }
    

    // Si es mozo, push a clientes:
    if (this.perfil === 'mozo') {
      this.push.enviarPushPorRol(
        ['cliente_registrado','cliente_anonimo'],
        `Respuesta del mozo · Mesa ${this.numero}`,
        `${this.auth.usuarioActual?.nombre} · ${hora}`,
        
      ).subscribe({
        next: () => this.mostrarToast('Notificación enviada al cliente ', 'success'),
        error: () => this.mostrarToast('No se pudo enviar la notificación al cliente', 'danger'),
      });
    }
  }

  labelDePerfil(p: ChatMensaje['autor_perfil']) {
  return p === 'cliente' ? 'Cliente' : 'Mozo';
}

}
