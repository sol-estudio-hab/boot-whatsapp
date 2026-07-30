import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { ApiService } from '../../core/services/api';

@Component({
  selector: 'app-leads',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <section class="page">
      <header class="page-head">
        <h1>Leads</h1>
        <button type="button" (click)="leads.reload()">↻ Actualizar</button>
      </header>

      @if (leads.isLoading()) {
        <p class="muted">Cargando leads…</p>
      } @else if (leads.error()) {
        <p class="error">No se pudieron cargar los leads.</p>
      } @else {
        <table>
          <thead>
            <tr>
              <th>Número</th>
              <th>Nombre</th>
              <th>Paso</th>
              <th>Última actividad</th>
            </tr>
          </thead>
          <tbody>
            @for (lead of leads.value(); track lead.numero) {
              <tr>
                <td>{{ lead.numero }}</td>
                <td>{{ lead.nombre ?? '—' }}</td>
                <td><span class="badge">{{ lead.step }}</span></td>
                <td>{{ fecha(lead.lastMessage) }}</td>
              </tr>
            } @empty {
              <tr><td colspan="4" class="muted">Sin leads todavía.</td></tr>
            }
          </tbody>
        </table>
      }
    </section>
  `,
})
export class Leads {
  private readonly api = inject(ApiService);
  readonly leads = this.api.leads;

  fecha(iso: string): string {
    if (!iso) return '—';
    const d = new Date(iso);
    return Number.isNaN(d.getTime()) ? '—' : d.toLocaleString('es-CO');
  }
}
