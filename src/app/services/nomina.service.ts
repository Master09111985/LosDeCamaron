import { Injectable, inject } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable } from 'rxjs';
import { environment } from '../../../src/environments/environment';
import { CrearIncidenciaDto, RangoFechaDto, ReporteNominaDto } from '../interfaces/nomina.interface';

@Injectable({
  providedIn: 'root'
})
export class NominaService {
  private env: string = environment.someeUrl;
  private http = inject(HttpClient);
  private apiUrl = `${this.env}nomina`;

  generarReporte(fechas: RangoFechaDto): Observable<ReporteNominaDto[]> {
    return this.http.post<ReporteNominaDto[]>(`${this.apiUrl}/Generar`, fechas);
  }

  crearIncidencia(dto: CrearIncidenciaDto): Observable<any> {
    return this.http.post<any>(`${this.apiUrl}/Incidencias`, dto);
  }

  eliminarIncidencia(id: number): Observable<any> {
    return this.http.delete<any>(`${this.apiUrl}/Incidencias/${id}`);
  }
}