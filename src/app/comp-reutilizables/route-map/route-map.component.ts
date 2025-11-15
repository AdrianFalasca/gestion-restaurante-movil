import { Component, Input, OnDestroy, AfterViewInit, ElementRef, ViewChild, inject, NgZone } from '@angular/core';
import { CommonModule } from '@angular/common';
import * as L from 'leaflet';

type OSRMRouteResponse = {
  code: string;
  routes: Array<{
    geometry: { coordinates: [number, number][], type: 'LineString' };
    distance: number;   // metros
    duration: number;   // segundos
  }>;
};

@Component({
  selector: 'app-route-map',
  standalone: true,
  imports: [CommonModule],
  template: `
    <div class="map-header">
      <div class="pill">
        <!-- ✅ Dirección en grande (lo más importante para el delivery) -->
        <div class="addr-principal">
          📍 {{ direccionCliente || 'Dirección no disponible' }}
        </div>

        <!-- ⏱️ ETA y distancia, en segundo plano -->
        <div *ngIf="etaSeg !== null" class="eta-line">
          Tiempo estimado: {{ (etaSeg!/60) | number:'1.0-0' }} min • {{ (distM!/1000) | number:'1.1-1' }} km
        </div>
      </div>
    </div>

    <div #container id="route-map-container"></div>
  `,
  styles: [`
    :host {
      display: grid;
      grid-template-rows: auto 1fr;
      min-height: 100%;
      background: #0f0f0f;
    }

    .map-header {
      padding: 10px 12px 0;
      display: flex;
      justify-content: center;
    }

    .pill {
      background: rgba(255,255,255,.06);
      color: #f5f5f5;
      border: 1px solid #F48C2A;
      border-radius: 18px;
      padding: 10px 14px;
      text-align: center;
      max-width: 100%;
      /* 👇👇👇 NUEVO */
      margin-bottom: 6px;
    }

    /* 🧠 Dirección bien grande y legible para el motoquero */
    .addr-principal {
      font-size: 22px;
      line-height: 1.2;
      font-weight: 900;
      letter-spacing: 0.03em;
      text-transform: uppercase;
      white-space: normal;
      word-break: break-word;
    }

    /* ETA + distancia, más chico */
    .eta-line {
      margin-top: 6px;
      font-size: 13px;
      opacity: .9;
    }

    #route-map-container {
      width: 100%;
      height: calc(100vh - 120px);
    }

    @media (max-height: 700px){
      #route-map-container {
        height: calc(100vh - 90px);
      }
    }

    /* Glow suave a los marcadores personalizados */
    .saosa-marker {
      filter: drop-shadow(0 2px 6px rgba(0,0,0,.6));
    }

    /* ✅ Botones de zoom visibles (+ / −) */
    :host ::ng-deep .leaflet-control-zoom a,
    :host ::ng-deep .leaflet-bar a {
      color: #0f0f0f !important;   /* negro sobre el fondo blanco */
      font-weight: 800;
      font-size: 18px;
      line-height: 26px;
      text-shadow: none;
    }

    @media (max-width: 400px) {
      .addr-principal {
        font-size: 20px;
      }
    }
  `]
})
export class RouteMapComponent implements AfterViewInit, OnDestroy {
  private zone = inject(NgZone);

  @Input() origenLat!: number;
  @Input() origenLng!: number;
  @Input() destinoLat!: number;
  @Input() destinoLng!: number;
  @Input() direccionCliente?: string | null;
  @Input() pedidoId?: number | null; // 👈 ya no se usa en el template, pero no molesta

  @ViewChild('container', { static: true }) containerRef!: ElementRef<HTMLDivElement>;

  private map?: L.Map;
  private tiles?: L.TileLayer;
  private routeLayer?: L.GeoJSON;
  private originMarker?: L.Marker;
  private destMarker?: L.Marker;

  distM: number | null = null;
  etaSeg: number | null = null;

  private makeIcon(url: string, size: [number, number] = [40, 40]) {
    const [w, h] = size;
    return L.icon({
      iconUrl: url,
      iconSize: [w, h],
      iconAnchor: [w / 2, h - 2],
      popupAnchor: [0, -h + 8],
      className: 'saosa-marker'
    });
  }

  ngAfterViewInit(): void {
    if (![this.origenLat, this.origenLng, this.destinoLat, this.destinoLng].every(v => Number.isFinite(v))) {
      console.warn('RouteMap: coordenadas inválidas', {
        oLat: this.origenLat,
        oLng: this.origenLng,
        dLat: this.destinoLat,
        dLng: this.destinoLng
      });
      return;
    }

    this.zone.runOutsideAngular(() => {
      const el = this.containerRef.nativeElement;
      if (!el.style.height) el.style.height = 'calc(100vh - 120px)';

      this.map = L.map(el, {
        zoomControl: true,
        attributionControl: false,
        worldCopyJump: false,
        maxBoundsViscosity: 0.75,
      });

      this.tiles = L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 20 });
      this.tiles.addTo(this.map);

      const originIcon = this.makeIcon('assets/imgs/logo_negro.png', [40, 40]);
      const destIcon   = this.makeIcon('assets/imgs/map.png', [40, 40]);

      this.originMarker = L.marker([this.origenLat, this.origenLng], {
        title: 'Origen',
        icon: originIcon,
        zIndexOffset: 500
      }).addTo(this.map).bindPopup('📦 Local');

      this.destMarker = L.marker([this.destinoLat, this.destinoLng], {
        title: 'Destino',
        icon: destIcon,
        zIndexOffset: 600
      }).addTo(this.map).bindPopup('📍 Cliente');

      this.robustFit(0);

      let tileTimer: any;
      this.tiles.on('load', () => {
        clearTimeout(tileTimer);
        tileTimer = setTimeout(() => this.robustFit(0), 60);
      });

      setTimeout(() => this.robustFit(0), 150);
      setTimeout(() => this.robustFit(0), 350);

      window.addEventListener('resize', this.onResize);

      this.fetchAndDrawRoute().catch(err => {
        console.warn('OSRM error, usando línea recta', err);
        L.polyline([[this.origenLat, this.origenLng], [this.destinoLat, this.destinoLng]], { weight: 4 }).addTo(this.map!);
        this.robustFit(0);
      });

      setTimeout(() => this.map?.invalidateSize(), 250);
    });
  }

  ngOnDestroy(): void {
    window.removeEventListener('resize', this.onResize);
    this.map?.remove();
    this.map = undefined;
  }

  private async fetchAndDrawRoute() {
    const url = `https://router.project-osrm.org/route/v1/driving/` +
      `${this.origenLng},${this.origenLat};${this.destinoLng},${this.destinoLat}` +
      `?overview=full&geometries=geojson`;

    const resp = await fetch(url);
    if (!resp.ok) throw new Error('OSRM no disponible');
    const data: OSRMRouteResponse = await resp.json();
    if (!data?.routes?.length) throw new Error('Sin rutas');

    const r = data.routes[0];
    this.distM  = Math.round(r.distance);
    this.etaSeg = Math.round(r.duration);

    if (this.routeLayer) this.routeLayer.remove();
    this.routeLayer = L.geoJSON(r.geometry as any, { style: { weight: 5 } });
    this.routeLayer.addTo(this.map!);

    this.robustFit(0);
  }

  private robustFit(attempt = 0): void {
    if (!this.map) return;

    const MAX_ATTEMPTS = 12;
    const PAD = 0.22;
    const el = this.containerRef.nativeElement;

    const rect = el.getBoundingClientRect();
    const visible = rect.width > 60 && rect.height > 120;

    if (!visible && attempt < MAX_ATTEMPTS) {
      setTimeout(() => this.robustFit(attempt + 1), 90);
      return;
    }

    this.map.invalidateSize(false);

    const size = this.map.getSize();
    if ((size.x < 60 || size.y < 120) && attempt < MAX_ATTEMPTS) {
      setTimeout(() => this.robustFit(attempt + 1), 90);
      return;
    }

    let bounds: L.LatLngBoundsExpression;
    if (this.routeLayer) {
      const b = (this.routeLayer as any).getBounds?.();
      bounds = (b && b.isValid())
        ? b.pad(PAD)
        : L.latLngBounds([this.origenLat, this.origenLng], [this.destinoLat, this.destinoLng]).pad(PAD);
    } else {
      bounds = L.latLngBounds([this.origenLat, this.origenLng], [this.destinoLat, this.destinoLng]).pad(PAD);
    }

    this.map.fitBounds(bounds as any, { animate: attempt > 0 });

    const z = this.map.getZoom();
    if (z < 8) {
      const center = (bounds as any).getCenter
        ? (bounds as any).getCenter()
        : L.latLng(
            (this.origenLat + this.destinoLat) / 2,
            (this.origenLng + this.destinoLng) / 2
          );
      this.map.setView(center, 13, { animate: true });
    }

    if (attempt === 0) {
      setTimeout(() => this.robustFit(attempt + 1), 200);
    }
  }

  private onResize = () => {
    clearTimeout((this as any)._rzT);
    (this as any)._rzT = setTimeout(() => this.robustFit(0), 120);
  };
}
