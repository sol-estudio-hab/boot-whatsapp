import { Injectable } from '@angular/core';
import { httpResource } from '@angular/common/http';
import { environment } from '../../../environments/environment';
import { Lead, RoomsResponse, Stats } from '../models/models';

/**
 * Capa de acceso al backend Express (Sol Estudio HAB).
 *
 * Cada endpoint se expone como un `httpResource` reactivo: el componente lee
 * `.value()`, `.isLoading()` y `.error()` como signals, y refresca con
 * `.reload()`. No hay suscripciones manuales que limpiar.
 */
@Injectable({ providedIn: 'root' })
export class ApiService {
  private readonly base = environment.apiUrl;

  readonly rooms = httpResource<RoomsResponse>(() => `${this.base}/habitaciones`, {
    defaultValue: { disponibles: [], enProceso: [] },
  });

  readonly leads = httpResource<Lead[]>(() => `${this.base}/leads`, {
    defaultValue: [],
  });

  readonly stats = httpResource<Stats>(() => `${this.base}/stats`);
}
