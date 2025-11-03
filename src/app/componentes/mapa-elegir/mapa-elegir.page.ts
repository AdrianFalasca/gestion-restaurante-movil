import { Component, AfterViewInit, NgZone, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { IonContent, IonButton, IonInput, IonToast } from '@ionic/angular/standalone';
import { NavbarComponent } from "src/app/comp-reutilizables/navbar/navbar.component";
import * as L from 'leaflet';

import { PedidosService } from 'src/app/servicios/pedidos.service';
import { UsuarioService } from 'src/app/servicios/usuario-service';
import { ConfirmacionModalComponent } from "../modales/confirmacion-modal/confirmacion-modal.component";
import { Router } from '@angular/router';

import { Capacitor } from '@capacitor/core';
import { Geolocation } from '@capacitor/geolocation';

type NominatimAddress = {
  road?: string;
  pedestrian?: string;
  path?: string;
  house_number?: string;
  suburb?: string;
  neighbourhood?: string;
  village?: string;
  town?: string;
  city?: string;
  municipality?: string;
  county?: string;
  state?: string;
  postcode?: string;
  country?: string;
};

@Component({
  selector: 'app-mapa-elegir',
  standalone: true,
  templateUrl: './mapa-elegir.page.html',
  styleUrls: ['./mapa-elegir.page.scss'],
  imports: [CommonModule, FormsModule, IonContent, IonButton, IonInput, IonToast, NavbarComponent, ConfirmacionModalComponent]
})
export class MapaElegirPage implements AfterViewInit {
  private map?: L.Map;
  private userMarker?: L.Marker;
  private localMarker?: L.Marker;

  direccionTexto = '';
  lat: number | null = null;
  lng: number | null = null;

  guardando = false;
  toastMsg = '';
  showToast = false;

  // Modal de confirmación
  showConfirm = false;
  confirmTitle = 'Confirmar ubicación';
  modalMensaje = '';

  private zone = inject(NgZone);
  private pedidos = inject(PedidosService);
  private usuarioService = inject(UsuarioService);
  private router = inject(Router);

  // Íconos
  private userIcon = L.icon({
    iconUrl: 'assets/imgs/map.png',
    iconSize: [44, 44],
    iconAnchor: [22, 44],
  });

  private localIcon = L.icon({
    iconUrl: 'assets/imgs/logo_negro.png',
    iconSize: [46, 46],
    iconAnchor: [23, 46],
  });

  // Coordenadas del local (Saosa)
  private SAOSA_LOCAL: L.LatLngExpression = [-34.6629, -58.3648];

  // ===== Configuración de validación =====
  private readonly SERVICE_AREA_KM = 7; // Radio de reparto (ajustar)

  ngAfterViewInit() {
    this.initMap();
  }

  private initMap() {
    const START_CENTER: L.LatLngExpression = [-34.6037, -58.3816];

    this.map = L.map('map', {
      center: START_CENTER,
      zoom: 13,
      zoomControl: true,
    });

    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 19,
      attribution: '&copy; OpenStreetMap contributors'
    }).addTo(this.map);

    setTimeout(() => this.map?.invalidateSize(), 0);
    setTimeout(() => this.map?.invalidateSize(), 300);

    // Local fijo
    this.localMarker = L.marker(this.SAOSA_LOCAL, { icon: this.localIcon })
      .addTo(this.map)
      .bindPopup('Saosa - Av. Bartolomé Mitre 250, Avellaneda');

    // Click → colocar marcador usuario
    this.map.on('click', (ev: L.LeafletMouseEvent) => {
      this.putUserMarker([ev.latlng.lat, ev.latlng.lng], false);
    });

    // Intentar centrar en ubicación real
    if (navigator.geolocation) {
      navigator.geolocation.getCurrentPosition(
        (pos) => {
          const p: [number, number] = [pos.coords.latitude, pos.coords.longitude];
          this.putUserMarker(p, true);
          this.map?.setView(p, 15);
        },
        () => {},
        { enableHighAccuracy: true, timeout: 6000 }
      );
    }
  }

  private dentroDeRadio(lat: number, lng: number): boolean {
    const a = L.latLng(lat, lng);
    const b = L.latLng(this.SAOSA_LOCAL as [number, number]);
    const distM = a.distanceTo(b);
    return distM <= this.SERVICE_AREA_KM * 1000;
  }

  private validarAddress(addr: NominatimAddress | undefined, lat?: number, lng?: number) {
    if (!addr) return { ok: false, reason: 'No se pudo normalizar la dirección.' };

    const calle = addr.road || addr.pedestrian || addr.path;
    const numero = addr.house_number;
    const localidad = addr.city || addr.town || addr.village;

    if (!calle) return { ok: false, reason: 'Falta la calle.' };
    if (!numero) return { ok: false, reason: 'Falta el número.' };
    if (!localidad) return { ok: false, reason: 'Falta la localidad/ciudad.' };

    // Restricciones básicas (opcional)
    if (addr.country && addr.country.toLowerCase() !== 'argentina')
      return { ok: false, reason: 'Solo entregamos dentro de Argentina.' };

    if (addr.state && !/buenos aires/i.test(addr.state))
      return { ok: false, reason: 'Por ahora solo en Provincia de Buenos Aires / AMBA.' };

    if (lat != null && lng != null && !this.dentroDeRadio(lat, lng))
      return { ok: false, reason: `La dirección está fuera del radio de ${this.SERVICE_AREA_KM} km.` };

    return { ok: true, reason: '' };
  }

  private async putUserMarker(latlng: L.LatLngExpression, center = false) {
    if (!this.map) return;

    if (!this.userMarker) {
      this.userMarker = L.marker(latlng, { draggable: true, icon: this.userIcon }).addTo(this.map);
      this.userMarker.on('dragend', async () => {
        const ll = this.userMarker!.getLatLng();
        this.zone.run(() => {
          this.lat = +ll.lat.toFixed(6);
          this.lng = +ll.lng.toFixed(6);
        });
        const rev = await this.reverseGeocode(this.lat!, this.lng!);
        const val = this.validarAddress(rev.address, this.lat!, this.lng!);
        if (!val.ok) {
          this.zone.run(() => this.direccionTexto = '');
          this.toast(val.reason);
          return;
        }
        this.zone.run(() => this.direccionTexto = rev.texto || '');
      });
    } else {
      this.userMarker.setLatLng(latlng);
    }

    const ll = this.userMarker.getLatLng();
    this.lat = +ll.lat.toFixed(6);
    this.lng = +ll.lng.toFixed(6);
    if (center) this.map!.setView(latlng as any, 15);

    const rev = await this.reverseGeocode(this.lat, this.lng);
    const val = this.validarAddress(rev.address, this.lat, this.lng);
    if (!val.ok) {
      this.zone.run(() => this.direccionTexto = '');
      this.toast(val.reason);
      return;
    }
    this.zone.run(() => this.direccionTexto = rev.texto || '');
  }

  async usarMiUbicacion() {
    try {
      if (Capacitor.isNativePlatform()) {
        // === App nativa (Android/iOS) ===
        const perm = await Geolocation.checkPermissions();
        if (perm.location !== 'granted') {
          const req = await Geolocation.requestPermissions();
          if (req.location !== 'granted') {
            this.toast('Activá el permiso de ubicación en Ajustes > Permisos de la app.');
            return;
          }
        }
        const pos = await Geolocation.getCurrentPosition({
          enableHighAccuracy: true,
          timeout: 8000
        });
        const p: [number, number] = [pos.coords.latitude, pos.coords.longitude];
        await this.putUserMarker(p, true);

      } else {
        // === Web / navegador ===
        const isSecure = location.protocol === 'https:' || location.hostname === 'localhost';
        if (!isSecure) {
          this.toast('En web, la ubicación requiere HTTPS (o localhost).');
          return;
        }
        if (!navigator.geolocation) {
          this.toast('Geolocalización no soportada en este navegador.');
          return;
        }
        navigator.geolocation.getCurrentPosition(
          async (pos) => {
            const p: [number, number] = [pos.coords.latitude, pos.coords.longitude];
            await this.putUserMarker(p, true);
          },
          () => this.toast('No se pudo obtener tu ubicación. Revisá permisos del sitio.'),
          { enableHighAccuracy: true, timeout: 8000 }
        );
      }
    } catch (e) {
      console.error(e);
      this.toast('Error de ubicación. Verificá permisos y GPS.');
    }
  }


  // ================= Helpers de geocodificación (normalizados) =================

  private formatearDireccion(addr: NominatimAddress): string {
    const calle = addr.road || addr.pedestrian || addr.path || '';
    const numero = addr.house_number ? ` ${addr.house_number}` : '';
    const barrio = addr.suburb || addr.neighbourhood;
    const localidad = addr.city || addr.town || addr.village;
    const municipio =
      addr.municipality && addr.municipality !== localidad ? addr.municipality : undefined;
    const provincia = addr.state;
    const cp = addr.postcode;
    const pais = addr.country;

    const partes: string[] = [];
    const l1 = [calle && `${calle}${numero}`].filter(Boolean).join('');
    if (l1) partes.push(l1);
    const l2 = [barrio, localidad].filter(Boolean).join(', ');
    if (l2) partes.push(l2);
    const l3 = [municipio, provincia].filter(Boolean).join(', ');
    if (l3) partes.push(l3);
    const l4 = [cp, pais].filter(Boolean).join(' ');
    if (l4) partes.push(l4);

    return partes.join(' · ');
  }

  private async reverseGeocode(lat: number, lng: number): Promise<{ texto: string | null; address?: NominatimAddress }> {
    try {
      const url = `https://nominatim.openstreetmap.org/reverse?lat=${lat}&lon=${lng}&format=json&addressdetails=1`;
      const resp = await fetch(url);
      const data = await resp.json();
      const addr: NominatimAddress | undefined = data?.address;
      const texto = addr ? this.formatearDireccion(addr) : null;
      return { texto, address: addr };
    } catch (err) {
      console.error('[GeoReverse] Error:', err);
      return { texto: null };
    }
  }

  private async geocodeDireccion(direccion: string): Promise<{ lat: number; lng: number; texto: string; address?: NominatimAddress } | null> {
    try {
      const url = `https://nominatim.openstreetmap.org/search?format=json&q=${encodeURIComponent(direccion)}&limit=1&addressdetails=1`;
      const resp = await fetch(url);
      const data = await resp.json();
      if (!Array.isArray(data) || data.length === 0) return null;

      const first = data[0];
      const lat = parseFloat(first.lat);
      const lng = parseFloat(first.lon);
      const addr: NominatimAddress = first.address || {};
      const texto = this.formatearDireccion(addr) || (first.display_name as string);
      return { lat, lng, texto, address: addr };
    } catch (err) {
      console.error('[GeoDirect] Error:', err);
      return null;
    }
  }

  // ====== Confirmación (abre TU modal) ======
  async abrirConfirmacion() {
    // 1) Debe haber input o pin
    if ((this.lat == null || this.lng == null) && !this.direccionTexto?.trim()) {
      this.toast('Elegí un punto en el mapa o escribí una dirección.');
      return;
    }

    // 2) Si el usuario tipeó, geocodifico y normalizo SIEMPRE
    if (this.direccionTexto?.trim()) {
      const geo = await this.geocodeDireccion(this.direccionTexto.trim());
      if (!geo) { this.toast('No se pudo localizar esa dirección. Revisá calle y número.'); return; }

      const val = this.validarAddress(geo.address, geo.lat, geo.lng);
      if (!val.ok) { this.toast(val.reason); return; }

      // Muevo/creo pin y seteo estado con la versión "bonita"
      this.lat = +geo.lat.toFixed(6);
      this.lng = +geo.lng.toFixed(6);
      await this.putUserMarker([this.lat, this.lng], true);
      this.direccionTexto = geo.texto;
    } else {
      // 3) Si no tipeó pero hay coords → reverse + validar
      if (this.lat == null || this.lng == null) { this.toast('Seleccioná un punto válido.'); return; }
      const rev = await this.reverseGeocode(this.lat, this.lng);
      const val = this.validarAddress(rev.address, this.lat, this.lng);
      if (!val.ok) { this.toast(val.reason); return; }
      this.direccionTexto = rev.texto || '';
    }

    // 4) Abrir TU modal ya con dirección completa validada
    this.modalMensaje = this.direccionTexto;
    this.showConfirm = true;
  }

  // Cierra el modal → si true, guardo
  onModalCerrar(acepta: boolean) {
    this.showConfirm = false;
    if (acepta) this.guardarEnPedido();
  }

  // ====== Guardar en pedidos ======
  async guardarEnPedido() {
    try {
      if (this.lat == null || this.lng == null) {
        this.toast('Seleccioná una ubicación válida.');
        return;
      }

      const rawId = this.usuarioService.usuarioActual?.id;
      if (!rawId) { this.toast('No se encontró el usuario logueado.'); return; }
      const usuarioId = Number(rawId);
      if (!usuarioId) { this.toast('No se pudo identificar el usuario.'); return; }

      this.guardando = true;

      const pedido = await this.pedidos.getOrCreatePedidoDeliveryPendiente({
        usuarioId,
        direccion_texto: this.direccionTexto || null,
        lat: this.lat,
        lng: this.lng,
      });

      await this.pedidos.actualizarDireccionEntrega(pedido.id, {
        direccion_texto: this.direccionTexto || null,
        lat: this.lat,
        lng: this.lng,
      });

      this.toast('Ubicación guardada con éxito.');

      this.router.navigate(['/delivery'], {
        replaceUrl: true,
        state: { openCart: true, fromMapa: true },
        queryParams: { openCart: 1 }
      });

    } catch (e) {
      console.error(e);
      this.toast('No se pudo guardar.');
    } finally {
      this.guardando = false;
    }
  }

  private toast(msg: string) {
    this.toastMsg = msg;
    this.showToast = true;
    setTimeout(() => (this.showToast = false), 1800);
  }
}
