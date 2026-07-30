# Panel Admin — Sol Estudio HAB (Angular)

Panel de administración para visualizar **habitaciones**, **leads** y **métricas**
del bot de WhatsApp. Consume la API REST que expone el backend Express
(`routes/api.js`), no toca Google Sheets ni WhatsApp directamente.

## Requisitos

> ⚠️ **Node ≥ 20.19** (o ≥ 22.12). Angular 21 **no funciona con Node 16**.
> Esta máquina tiene Node 16.20.2; actualiza Node antes de continuar
> (recomendado: [nvm-windows](https://github.com/coreybutler/nvm-windows) →
> `nvm install 22 && nvm use 22`).

## Arranque (desarrollo)

```bash
# 1. En la raíz del proyecto: levantar el backend (API en :3000)
npm start

# 2. En esta carpeta: instalar y servir el panel (en :4200)
cd admin-panel
npm install
npm start            # ng serve  ->  http://localhost:4200
```

En desarrollo el panel llama a `http://localhost:3000/api` (ver
`src/environments/environment.development.ts`). El backend habilita CORS para
ese origen en `routes/api.js`.

## Build de producción

```bash
npm run build        # genera dist/admin-panel/
```

En producción `apiUrl` es `/api` (relativo): sirve el contenido de
`dist/admin-panel/` desde el mismo dominio que el backend (o detrás del mismo
reverse proxy).

## Arquitectura

```
src/app/
├── app.ts                      # raíz: navbar + <router-outlet>
├── app.config.ts               # providers (zoneless, router, httpClient)
├── app.routes.ts               # rutas con lazy loadComponent
├── core/
│   ├── models/models.ts        # interfaces Room, Lead, Stats…
│   └── services/api.ts         # ApiService: httpResource por endpoint
└── features/
    ├── dashboard/dashboard.ts  # métricas (/api/stats)
    ├── rooms/rooms.ts          # habitaciones (/api/habitaciones)
    └── leads/leads.ts          # leads (/api/leads)
```

Stack Angular moderno: **standalone components, signals, `httpResource`,
control flow `@if/@for`, `inject()`, `OnPush` y change detection zoneless**.

## Endpoints que consume (backend)

| Método | Ruta                 | Devuelve                              |
| ------ | -------------------- | ------------------------------------- |
| GET    | `/api/health`        | estado del servicio                   |
| GET    | `/api/habitaciones`  | `{ disponibles[], enProceso[] }`      |
| GET    | `/api/leads`         | lista de leads (de `data/estado.json`)|
| GET    | `/api/leads/:numero` | un lead                               |
| GET    | `/api/stats`         | métricas agregadas                    |
