import { Routes } from '@angular/router';

export const routes: Routes = [
  { path: '', pathMatch: 'full', redirectTo: 'dashboard' },
  {
    path: 'dashboard',
    title: 'Dashboard',
    loadComponent: () => import('./features/dashboard/dashboard').then((m) => m.Dashboard),
  },
  {
    path: 'habitaciones',
    title: 'Habitaciones',
    loadComponent: () => import('./features/rooms/rooms').then((m) => m.Rooms),
  },
  {
    path: 'leads',
    title: 'Leads',
    loadComponent: () => import('./features/leads/leads').then((m) => m.Leads),
  },
  { path: '**', redirectTo: 'dashboard' },
];
