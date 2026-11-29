import { Injectable, inject } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable } from 'rxjs';
import { environment } from '../../environments/environment';
import { Categoria, CrearCategoriaDto } from '../interfaces/categoria.interface';

@Injectable({
  providedIn: 'root'
})
export class CategoriaService {
  private env: string = environment.someeUrl;
  private http = inject(HttpClient);
  private apiUrl = `${this.env}categoria`;

  getCategorias(): Observable<Categoria[]> {
    return this.http.get<Categoria[]>(`${this.apiUrl}/listar`);
  }

  getCategoriasActivas(): Observable<Categoria[]> {
    return this.http.get<Categoria[]>(`${this.apiUrl}/activas`);
  }

  crearCategoria(categoria: CrearCategoriaDto): Observable<Categoria> {
    return this.http.post<Categoria>(`${this.apiUrl}/crear`, categoria);
  }

  actualizarCategoria(id: number, categoria: Categoria): Observable<any> {
    return this.http.put<any>(`${this.apiUrl}/actualizar/${id}`, categoria);
  }

  borrarCategoria(id: number): Observable<any> {
    return this.http.delete<any>(`${this.apiUrl}/eliminar/${id}`);
  }
}