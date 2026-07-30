import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { ApiService } from '../../core/services/api';

@Component({
  selector: 'app-dashboard',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <section class="page">
      <header class="page-head">
        <h1>Dashboard</h1>
        <button type="button" (click)="stats.reload()">↻ Actualizar</button>
      </header>

      @if (stats.isLoading()) {
        <p class="muted">Cargando métricas…</p>
      } @else if (stats.error()) {
        <p class="error">No se pudo cargar. ¿Está corriendo el backend en el puerto 3000?</p>
      } @else if (stats.value(); as s) {
        <div class="cards">
          <div class="card"><span class="num">{{ s.leads.total }}</span><span class="label">Leads totales</span></div>
          <div class="card"><span class="num">{{ s.leads.completados }}</span><span class="label">Completados</span></div>
          <div class="card"><span class="num">{{ s.leads.enProceso }}</span><span class="label">En proceso</span></div>
          <div class="card"><span class="num">{{ s.rooms.disponibles }}</span><span class="label">Hab. disponibles</span></div>
          <div class="card"><span class="num">{{ s.rooms.enProceso }}</span><span class="label">Hab. en proceso</span></div>
        </div>

        <h2>Leads por paso</h2>
        <ul class="steps">
          @for (entry of stepEntries(); track entry[0]) {
            <li><code>{{ entry[0] }}</code><strong>{{ entry[1] }}</strong></li>
          } @empty {
            <li class="muted">Sin datos todavía.</li>
          }
        </ul>
      }
    </section>
  `,
})
export class Dashboard {
  private readonly api = inject(ApiService);
  readonly stats = this.api.stats;

  readonly stepEntries = computed<[string, number][]>(() =>
    Object.entries(this.stats.value()?.leads.byStep ?? {}),
  );
}
