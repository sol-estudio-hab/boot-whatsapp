import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { ApiService } from '../../core/services/api';
import { Room } from '../../core/models/models';

@Component({
  selector: 'app-rooms',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <section class="page">
      <header class="page-head">
        <h1>Habitaciones</h1>
        <button type="button" (click)="rooms.reload()">↻ Actualizar</button>
      </header>

      @if (rooms.isLoading()) {
        <p class="muted">Cargando habitaciones…</p>
      } @else if (rooms.error()) {
        <p class="error">No se pudo leer Google Sheets. Revisa SHEET_ID en el backend.</p>
      } @else {
        <h2>Disponibles ({{ rooms.value().disponibles.length }})</h2>
        <div class="grid">
          @for (room of rooms.value().disponibles; track room.nombre) {
            <article class="room">
              <h3>{{ room.nombre }}</h3>
              <p class="muted">{{ room.descripcion_corta }}</p>
              <p class="price">{{ precio(room) }}</p>
              @if (room.video_url) {
                <a [href]="room.video_url" target="_blank" rel="noopener">Ver video tour</a>
              }
            </article>
          } @empty {
            <p class="muted">No hay habitaciones disponibles.</p>
          }
        </div>

        <h2>En proceso ({{ rooms.value().enProceso.length }})</h2>
        <div class="grid">
          @for (room of rooms.value().enProceso; track room.nombre) {
            <article class="room dim">
              <h3>{{ room.nombre }}</h3>
              <p class="muted">{{ room.descripcion_corta }}</p>
              <p class="price">{{ precio(room) }}</p>
            </article>
          } @empty {
            <p class="muted">Ninguna en proceso.</p>
          }
        </div>
      }
    </section>
  `,
})
export class Rooms {
  private readonly api = inject(ApiService);
  readonly rooms = this.api.rooms;

  /** Formatea el mejor precio disponible de la habitación. */
  precio(room: Room): string {
    const tiers = room.precios;
    if (tiers?.price_12_months) {
      return `Desde $${tiers.price_12_months.toLocaleString('es-CO')}/mes`;
    }
    const base = Number(room.precio);
    return Number.isFinite(base)
      ? `$${base.toLocaleString('es-CO')}/mes`
      : String(room.precio ?? 'Sin precio');
  }
}
