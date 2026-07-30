/** Tarifas por compromiso de permanencia (de la hoja "Precios"). */
export interface PriceTiers {
  price_5_months: number | null;
  price_6_11_months: number | null;
  price_12_months: number | null;
}

/** Una habitación tal como la devuelve /api/habitaciones. */
export interface Room {
  nombre: string;
  descripcion_corta?: string;
  descripcion_completa?: string;
  precio?: number | string;
  video_url?: string;
  estado?: string;
  precios?: PriceTiers | null;
  // La hoja puede traer columnas extra; las dejamos accesibles sin perder el tipado base.
  [key: string]: unknown;
}

export interface RoomsResponse {
  disponibles: Room[];
  enProceso: Room[];
}

/** Un lead/conversación tal como lo devuelve /api/leads. */
export interface Lead {
  numero: string;
  step: string;
  nombre: string | null;
  data: Record<string, unknown>;
  welcomeSent: boolean;
  lastMessage: string;
  lastWelcome: string | null;
}

/** Métricas agregadas de /api/stats. */
export interface Stats {
  leads: {
    total: number;
    completados: number;
    reactivados: number;
    enProceso: number;
    byStep: Record<string, number>;
  };
  rooms: {
    disponibles: number;
    enProceso: number;
  };
}
