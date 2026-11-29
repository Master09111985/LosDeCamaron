export interface Platillo {
  id: number;
  nombre: string;
  descripcion?: string;
  precio: number;
  codigo: string;
  fotoUrl: string;
  fechaRegistro: string;
  estado: boolean;
  idCategoria?: number | null;
  categoriaNombre?: string | null;
}