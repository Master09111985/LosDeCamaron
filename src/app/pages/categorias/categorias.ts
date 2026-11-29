import { Component, OnInit, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormBuilder, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { MatIconModule } from '@angular/material/icon';
import { ToastService } from '../../services/toast.service';
import { Categoria } from '../../interfaces/categoria.interface';
import { CategoriaService } from '../../services/categoria.service';

@Component({
  selector: 'app-categorias',
  standalone: true,
  imports: [
    MatIconModule,
    CommonModule,
    ReactiveFormsModule
  ],
  templateUrl: './categorias.html',
  styleUrl: './categorias.css',
})
export class Categorias implements OnInit {
  
  private categoriaService = inject(CategoriaService);
  private toastService = inject(ToastService);
  private fb = inject(FormBuilder);

  categorias = signal<Categoria[]>([]);
  cargando = signal<boolean>(false);
  guardando = signal<boolean>(false);
  modalAbierto = signal<boolean>(false);
  categoriaEditando = signal<Categoria | null>(null);
  
  categoriaForm: FormGroup = this.fb.group({
    nombre: ['', [Validators.required, Validators.maxLength(100)]],
    descripcion: [''],
    estado: [true]
  });

  ngOnInit(): void {
    this.cargarDatos();
  }

  cargarDatos(): void {
    this.cargando.set(true);
    this.categoriaService.getCategorias().subscribe({
      next: (data) => {
        this.categorias.set(data);
        this.cargando.set(false);
      },
      error: (err) => {
        console.error(err);
        this.toastService.showError('Error al cargar las categorías');
        this.cargando.set(false);
      }
    });
  }

  abrirModal(categoria?: Categoria): void {
    if (categoria) {
      this.categoriaEditando.set(categoria);
      this.categoriaForm.patchValue({
        nombre: categoria.nombre,
        descripcion: categoria.descripcion,
        estado: categoria.estado
      });
    } else {
      this.categoriaEditando.set(null);
      this.categoriaForm.reset({ estado: true });
    }
    this.modalAbierto.set(true);
  }

  cerrarModal(): void {
    this.modalAbierto.set(false);
    this.categoriaEditando.set(null);
    this.categoriaForm.reset();
  }

  guardarCategoria(): void {
    if (this.categoriaForm.invalid) {
      this.categoriaForm.markAllAsTouched();
      return;
    }

    this.guardando.set(true);
    const formValue = this.categoriaForm.value;
    const categoriaEditando = this.categoriaEditando();

    if (categoriaEditando) {
      this.categoriaService.actualizarCategoria(categoriaEditando.id, {
        id: categoriaEditando.id,
        nombre: formValue.nombre,
        descripcion: formValue.descripcion,
        estado: formValue.estado
      }).subscribe({
        next: () => {
          this.toastService.showSuccess('Categoría actualizada correctamente');
          this.cerrarModal();
          this.cargarDatos();
          this.guardando.set(false);
        },
        error: (err) => {
          console.error(err);
          this.toastService.showError('Error al actualizar categoría');
          this.guardando.set(false);
        }
      });
    } else {
      this.categoriaService.crearCategoria({
        nombre: formValue.nombre,
        descripcion: formValue.descripcion,
        estado: formValue.estado
      }).subscribe({
        next: () => {
          this.toastService.showSuccess('Categoría creada correctamente');
          this.cerrarModal();
          this.cargarDatos();
          this.guardando.set(false);
        },
        error: (err) => {
          console.error(err);
          this.toastService.showError('Error al crear categoría');
          this.guardando.set(false);
        }
      });
    }
  }

  borrarCategoria(categoria: Categoria): void {
    if (confirm(`¿Está seguro de eliminar la categoría "${categoria.nombre}"?`)) {
      this.categoriaService.borrarCategoria(categoria.id).subscribe({
        next: () => {
          this.toastService.showSuccess('Categoría eliminada correctamente');
          this.cargarDatos();
        },
        error: (err) => {
          console.error(err);
          const msj = err.error?.mensaje || 'No se puede eliminar la categoría (puede tener platillos asociados)';
          this.toastService.showError(msj);
        }
      });
    }
  }
}