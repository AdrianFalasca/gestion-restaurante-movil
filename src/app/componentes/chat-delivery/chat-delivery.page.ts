import { Component, OnDestroy, OnInit, ViewChild, inject, signal, computed } from '@angular/core';
import {
  IonContent, IonHeader, IonToolbar, IonTitle, IonButtons, IonBackButton,
  IonList, IonTextarea, IonButton, IonSpinner
} from '@ionic/angular/standalone';
import { CommonModule, DatePipe, NgIf, NgFor } from '@angular/common';
import { ActivatedRoute, Router } from '@angular/router';
import { FormsModule } from '@angular/forms';

import { ChatDeliveryService, ChatMessage, ChatSenderRole } from 'src/app/servicios/chat-delivery.service';
import { AuthService } from 'src/app/servicios/auth-service';
import { Rol } from 'src/app/enums/enums';

@Component({
  selector: 'app-chat-delivery',
  standalone: true,
  templateUrl: './chat-delivery.page.html',
  styleUrls: ['./chat-delivery.page.scss'],
  imports: [
    IonContent, IonHeader, IonToolbar, IonTitle, IonButtons, IonBackButton,
    IonList, IonTextarea, IonButton, IonSpinner,
    CommonModule, DatePipe, NgIf, NgFor, FormsModule
  ],
})
export class ChatDeliveryPage implements OnInit, OnDestroy {
  @ViewChild(IonContent) content?: IonContent;

  private route = inject(ActivatedRoute);
  private router = inject(Router);
  private chat = inject(ChatDeliveryService);
  private auth = inject(AuthService);

  // Estado
  pedidoId = signal<number | null>(null);
  cargando = signal(true);
  mensajes = signal<ChatMessage[]>([]);
  
  texto = signal<string>(''); // <- importante

  // texto = signal('');

  myRole = computed<ChatSenderRole | null>(() => {
    const r = this.auth.usuarioActual?.rol;
    if (r === Rol.Delivery) return 'delivery';
    if (r === Rol.ClienteRegistrado) return 'cliente_registrado';
    return null;
  });

  // Info del cliente (para byline y placeholder)
  clienteInfo = signal<{ nombre: string; apellido: string; direccion: string | null } | null>(null);

/**
 * Limpia y acorta direcciones: devuelve solo la PRIMERA parte
 * antes de "·", coma, guion o cualquier separador común.
 * Ejemplo:
 * "Gobernador Udaondo 2232 · Villa Argerich, Lanús Oeste" 
 * → "Gobernador Udaondo 2232"
 */
private normalizarDireccion(raw: string | null | undefined): string | null {
  // Si viene null o vacío
  const s = (raw ?? '').trim();
  if (!s) return null;

  // Descartar basura o placeholders típicos
  const basura = ['undefined', 'null', '-', '/', '.', 'undefined/', 'undefined .'];
  if (basura.includes(s.toLowerCase())) return null;

  // También si son solo símbolos o palabras basura
  if (/^(undefined|null|\W)+$/i.test(s)) return null;

  // Quitar barra final colgada (por ejemplo “Calle 123/”)
  let limpia = s.replace(/\s*\/\s*$/, '');

  // Quedarse solo con la primera parte antes de separadores frecuentes
  // (· = middot U+00B7, comas, guiones cortos/largos)
  limpia = limpia.split(/\s*[·,–—-]\s*/)[0]?.trim() ?? '';

  // Si quedó vacía, devolver null
  return limpia || null;
}


  // Texto a mostrar: "Nombre Apellido — DirecciónCorta" (o solo nombre si no hay dirección válida)
  clienteDisplay = computed(() => {
    const c = this.clienteInfo();
    if (!c) return '';
    const nombre = [c.nombre, c.apellido].filter(Boolean).join(' ').trim() || 'Cliente';
    const dirCorta = this.normalizarDireccion(c.direccion);
    return dirCorta ? `${nombre} — ${dirCorta}` : nombre;
  });

  private unsubscribeRealtime: (() => void) | null = null;

  ngOnInit(): void {
    // tomar pedidoId de query o params
    let pidStr = this.route.snapshot.queryParamMap.get('pedidoId');
    if (!pidStr) pidStr = this.route.snapshot.paramMap.get('pedidoId') ?? this.route.snapshot.paramMap.get('id');
    const pid = pidStr ? Number(pidStr) : NaN;

    if (!Number.isFinite(pid) || pid <= 0) {
      this.router.navigateByUrl('/home');
      return;
    }

    this.pedidoId.set(pid);
    this.initChat(pid);
  }

  private async initChat(pid: number) {
    try {
      this.cargando.set(true);

      const [msgs] = await Promise.all([
        this.chat.listarMensajes(pid, 200),
        this.chat.obtenerInfoClienteDePedido(pid)
          .then(info => this.clienteInfo.set(info))
          .catch(() => this.clienteInfo.set(null))
      ]);

      this.mensajes.set(msgs);
      setTimeout(() => this.scrollToBottom(), 50);

      this.unsubscribeRealtime = this.chat.suscribirseMensajes(pid, (msg) => {
        this.mensajes.update(arr => [...arr, msg]);
        setTimeout(() => this.scrollToBottom(true), 20);
      });
    } finally {
      this.cargando.set(false);
    }
  }

  async enviar() {
    const pid = this.pedidoId();
    const role = this.myRole();
    const txt = this.texto().trim();
    if (!pid || !role || !txt) return;

    try {
      await this.chat.enviarMensaje(pid, txt, role);
      this.texto.set('');
    } catch (e: any) {
      console.warn('[chat] enviar error:', e?.message || e);
    }
  }

  private async scrollToBottom(smooth = false) {
    if (!this.content) return;
    try {
      await this.content.scrollToBottom(smooth ? 250 : 0);
    } catch {}
  }

  ngOnDestroy(): void {
    if (this.unsubscribeRealtime) {
      this.unsubscribeRealtime();
      this.unsubscribeRealtime = null;
    }
  }
}
