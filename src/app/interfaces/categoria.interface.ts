export interface Categoria {
  id: number;
  nombre: string;
  descripcion?: string;
  estado: boolean;
}

export interface CrearCategoriaDto {
  nombre: string;
  descripcion?: string;
  estado: boolean;
}