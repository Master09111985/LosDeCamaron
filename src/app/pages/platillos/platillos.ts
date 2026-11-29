import { Component, OnInit, inject, signal, computed } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormBuilder, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { MatIconModule } from '@angular/material/icon';

import { PlatilloService } from '../../services/platillo.service';
import { CategoriaService } from '../../services/categoria.service';
import { ToastService } from '../../services/toast.service';
import { Platillo } from '../../interfaces/platillo.interface';
import { Categoria } from '../../interfaces/categoria.interface';

@Component({
  selector: 'app-platillos',
  standalone: true,
  imports: [CommonModule, ReactiveFormsModule, MatIconModule],
  templateUrl: './platillos.html',
  styleUrl: './platillos.css',
})
export class Platillos implements OnInit {
  private platilloService = inject(PlatilloService);
  private categoriaService = inject(CategoriaService);
  private toastService = inject(ToastService);
  private fb = inject(FormBuilder);

  platillos = signal<Platillo[]>([]);
  categorias = signal<Categoria[]>([]);
  loading = signal<boolean>(true);
  guardando = signal<boolean>(false);
  modalAbierto = signal<boolean>(false);
  platilloEditando = signal<Platillo | null>(null);

  // Variables para la imagen
  fotoSeleccionada: File | null = null;
  fotoPrevia = signal<string | null>(null);

  // Buscador (busca por nombre, código o categoría)
  terminoBusqueda = signal<string>('');
  platillosFiltrados = computed(() => {
    const termino = this.terminoBusqueda().toLowerCase();
    const lista = this.platillos();
    if (!termino) return lista;
    return lista.filter(p =>
      p.nombre.toLowerCase().includes(termino) ||
      p.codigo.toLowerCase().includes(termino) ||
      (p.categoriaNombre?.toLowerCase().includes(termino) ?? false)
    );
  });

  platilloForm: FormGroup = this.fb.group({
    nombre: ['', [Validators.required, Validators.maxLength(150), Validators.minLength(3)]],
    descripcion: [''],
    precio: [null, [Validators.required, Validators.min(0.01)]],
    idCategoria: [null],
    estado: [true]
  });

  ngOnInit() {
    this.cargarDatos();
    this.cargarCategorias();
  }

  cargarDatos(): void {
    this.loading.set(true);
    this.platilloService.getPlatillos().subscribe({
      next: (data) => {
        this.platillos.set(data);
        this.loading.set(false);
      },
      error: (err) => {
        console.error(err);
        this.toastService.showError('Error al cargar los platillos');
        this.loading.set(false);
      }
    });
  }

  cargarCategorias(): void {
    this.categoriaService.getCategoriasActivas().subscribe({
      next: (data) => {
        this.categorias.set(data);
      },
      error: (err) => {
        console.error('Error al cargar las categorías', err);
      }
    });
  }

  actualizarBusqueda(event: Event) {
    const input = event.target as HTMLInputElement;
    this.terminoBusqueda.set(input.value);
  }

  obtenerRutaImagen(url?: string): string {
    return url || 'assets/placeholder-food.png';
  }

  abrirModal(platillo?: Platillo): void {
    this.fotoSeleccionada = null;

    if (platillo) {
      this.platilloEditando.set(platillo);
      this.platilloForm.patchValue({
        nombre: platillo.nombre,
        descripcion: platillo.descripcion,
        precio: platillo.precio,
        idCategoria: platillo.idCategoria ?? null,
        estado: platillo.estado
      });
      this.fotoPrevia.set(this.obtenerRutaImagen(platillo.fotoUrl));
    } else {
      this.platilloEditando.set(null);
      this.platilloForm.reset({ estado: true, idCategoria: null });
      this.fotoPrevia.set(null);
    }

    this.modalAbierto.set(true);
  }

  cerrarModal(): void {
    this.modalAbierto.set(false);
    this.platilloEditando.set(null);
    this.platilloForm.reset();
    this.fotoSeleccionada = null;
    this.fotoPrevia.set(null);
  }

  onFileSelected(event: any) {
    const file: File = event.target.files[0];
    if (file) {
      this.fotoSeleccionada = file;

      const reader = new FileReader();
      reader.onload = e => this.fotoPrevia.set(reader.result as string);
      reader.readAsDataURL(file);
    }
  }

  guardarPlatillo(): void {
    if (this.platilloForm.invalid) {
      this.platilloForm.markAllAsTouched();
      return;
    }

    const platilloEditando = this.platilloEditando();

    if (!platilloEditando && !this.fotoSeleccionada) {
      this.toastService.showError('Debes seleccionar una foto para el platillo nuevo');
      return;
    }

    this.guardando.set(true);
    const formValue = this.platilloForm.value;

    const formData = new FormData();
    formData.append('nombre', formValue.nombre);
    formData.append('descripcion', formValue.descripcion || '');
    formData.append('precio', formValue.precio.toString());

    if (formValue.idCategoria !== null && formValue.idCategoria !== '' && formValue.idCategoria !== undefined) {
      formData.append('idCategoria', formValue.idCategoria.toString());
    }

    if (this.fotoSeleccionada) {
      formData.append('foto', this.fotoSeleccionada);
    }

    if (platilloEditando) {
      formData.append('id', platilloEditando.id.toString());
      formData.append('estado', formValue.estado ? 'true' : 'false');

      this.platilloService.actualizarPlatillo(platilloEditando.id, formData).subscribe({
        next: () => {
          this.toastService.showSuccess('Platillo actualizado correctamente');
          this.cerrarModal();
          this.cargarDatos();
          this.guardando.set(false);
        },
        error: (err) => this.manejarErrorGuardado(err)
      });
    } else {
      this.platilloService.crearPlatillo(formData).subscribe({
        next: () => {
          this.toastService.showSuccess('Platillo creado correctamente');
          this.cerrarModal();
          this.cargarDatos();
          this.guardando.set(false);
        },
        error: (err) => this.manejarErrorGuardado(err)
      });
    }
  }

  manejarErrorGuardado(err: any) {
    console.error(err);
    const msj = err.error && err.error[''] ? err.error[''][0] : 'Ocurrió un error al guardar';
    this.toastService.showError(typeof msj === 'string' ? msj : 'Error al guardar');
    this.guardando.set(false);
  }

  borrarPlatillo(platillo: Platillo): void {
    if (confirm(`¿Estás seguro de eliminar el platillo "${platillo.nombre}"?`)) {
      this.loading.set(true);
      this.platilloService.borrarPlatillo(platillo.id).subscribe({
        next: () => {
          this.toastService.showSuccess('Platillo eliminado correctamente');
          this.cargarDatos();
        },
        error: (err) => {
          console.error(err);
          const msj = err.error && err.error[''] ? err.error[''][0] : 'Error al eliminar el platillo';
          this.toastService.showError(msj);
          this.loading.set(false);
        }
      });
    }
  }
}