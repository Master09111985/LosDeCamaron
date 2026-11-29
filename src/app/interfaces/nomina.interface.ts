export interface RangoFechaDto {
  fechaInicio: string;
  fechaFin: string;
}

export interface IncidenciaResumenDto {
  id: number;
  tipoIncidencia: number; // 1: Permiso c/goce, 2: Sin goce, 3: Incapacidad, 4: Vacaciones, 5: Falta
  nombreTipo: string;
  fechaInicio: string;
  fechaFin: string;
  diasAplicados: number;
  pagarPrimaVacacional: boolean;
  folioImss?: string;
  comentarios?: string;
}

export interface CrearIncidenciaDto {
  empleadoId: number;
  fechaInicio: string;
  fechaFin: string;
  tipoIncidencia: number;
  pagarPrimaVacacional: boolean;
  folioImss?: string;
  comentarios?: string;
}

export interface ReporteNominaDto {
  empleadoId: number;
  nombreEmpleado: string;
  salarioSemanal: number;
  pagoPorMinuto: number;
  totalMinutosTrabajados: number;
  minutosIncidenciasPagadas: number;
  minutosRetardo: number;
  descuentoRetardos: number;
  primaVacacional: number;
  totalAPagar: number;
  totalAsistencias: number;
  incidencias: IncidenciaResumenDto[];
}