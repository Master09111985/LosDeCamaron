import { Component, OnInit, inject, signal, computed } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormBuilder, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { MatIconModule } from '@angular/material/icon';

import { NominaService } from '../../services/nomina.service';
import { EmpleadoService } from '../../services/empleado.service';
import { ToastService } from '../../services/toast.service';
import {
  CrearIncidenciaDto,
  IncidenciaResumenDto,
  ReporteNominaDto
} from '../../interfaces/nomina.interface';

@Component({
  selector: 'app-nomina',
  standalone: true,
  imports: [
    CommonModule,
    ReactiveFormsModule,
    MatIconModule
  ],
  templateUrl: './nomina.html',
  styleUrl: './nomina.css',
})
export class Nomina implements OnInit {
  private nominaService = inject(NominaService);
  private empleadoService = inject(EmpleadoService);
  private toastService = inject(ToastService);
  private fb = inject(FormBuilder);

  reportes = signal<ReporteNominaDto[]>([]);
  empleados = signal<any[]>([]);
  cargando = signal<boolean>(false);
  reporteGenerado = signal<boolean>(false);

  // Estado del modal de incidencias
  modalIncidencia = signal<boolean>(false);
  guardandoIncidencia = signal<boolean>(false);

  // Totales generales para el pie de la tabla
  totalesGenerales = computed(() => {
    const lista = this.reportes();
    return lista.reduce(
      (acc, fila) => ({
        salarioBase: acc.salarioBase + fila.salarioSemanal,
        minutosTrabajados: acc.minutosTrabajados + fila.totalMinutosTrabajados,
        minutosIncidencias: acc.minutosIncidencias + fila.minutosIncidenciasPagadas,
        minutosRetardo: acc.minutosRetardo + fila.minutosRetardo,
        descuentoRetardos: acc.descuentoRetardos + fila.descuentoRetardos,
        primaVacacional: acc.primaVacacional + fila.primaVacacional,
        totalAPagar: acc.totalAPagar + fila.totalAPagar,
      }),
      {
        salarioBase: 0,
        minutosTrabajados: 0,
        minutosIncidencias: 0,
        minutosRetardo: 0,
        descuentoRetardos: 0,
        primaVacacional: 0,
        totalAPagar: 0,
      }
    );
  });

  tiposIncidencia = [
    { id: 1, nombre: 'Permiso con goce de sueldo (100%)' },
    { id: 2, nombre: 'Permiso sin goce de sueldo ($0)' },
    { id: 3, nombre: 'Incapacidad IMSS ($0)' },
    { id: 4, nombre: 'Vacaciones (100% + opción Prima 25%)' },
    { id: 5, nombre: 'Falta injustificada ($0)' }
  ];

  filtroForm: FormGroup = this.fb.group({
    fechaInicio: ['', Validators.required],
    fechaFin: ['', Validators.required]
  });

  incidenciaForm: FormGroup = this.fb.group({
    empleadoId: ['', Validators.required],
    tipoIncidencia: ['', Validators.required],
    fechaInicio: ['', Validators.required],
    fechaFin: ['', Validators.required],
    pagarPrimaVacacional: [false],
    folioImss: [''],
    comentarios: ['', Validators.maxLength(300)]
  });

  ngOnInit(): void {
    this.cargarEmpleados();
  }

  cargarEmpleados(): void {
    this.empleadoService.getEmpleados().subscribe({
      next: (data) => {
        const activos = data.filter((e: any) => e.estado !== false);
        this.empleados.set(activos);
      },
      error: (err) => console.error('Error al cargar empleados', err)
    });
  }

  generarNomina(): void {
    if (this.filtroForm.invalid) {
      this.filtroForm.markAllAsTouched();
      return;
    }

    this.cargando.set(true);
    const fechas = this.filtroForm.value;

    this.nominaService.generarReporte(fechas).subscribe({
      next: (data) => {
        this.reportes.set(data);
        this.reporteGenerado.set(true);
        this.cargando.set(false);

        if (data.length === 0) {
          this.toastService.showError('No se encontraron asistencias ni incidencias en este periodo');
        } else {
          this.toastService.showSuccess('Reporte de nómina generado exitosamente');
        }
      },
      error: (err) => {
        console.error(err);
        this.toastService.showError('Error al calcular la nómina');
        this.cargando.set(false);
      }
    });
  }

  // --- GESTIÓN DE INCIDENCIAS ---
  abrirModalIncidencia(empleadoId?: number): void {
    const fechaInicioFiltro = this.filtroForm.get('fechaInicio')?.value || '';

    this.incidenciaForm.reset({
      empleadoId: empleadoId ?? '',
      tipoIncidencia: '',
      fechaInicio: fechaInicioFiltro,
      fechaFin: fechaInicioFiltro,
      pagarPrimaVacacional: false,
      folioImss: '',
      comentarios: ''
    });

    this.modalIncidencia.set(true);
  }

  cerrarModalIncidencia(): void {
    this.modalIncidencia.set(false);
    this.incidenciaForm.reset();
  }

  esVacaciones(): boolean {
    return Number(this.incidenciaForm.get('tipoIncidencia')?.value) === 4;
  }

  esIncapacidad(): boolean {
    return Number(this.incidenciaForm.get('tipoIncidencia')?.value) === 3;
  }

  guardarIncidencia(): void {
    if (this.incidenciaForm.invalid) {
      this.incidenciaForm.markAllAsTouched();
      return;
    }

    const val = this.incidenciaForm.value;
    if (val.fechaInicio > val.fechaFin) {
      this.toastService.showError('La fecha inicio no puede ser mayor a la fecha fin');
      return;
    }

    this.guardandoIncidencia.set(true);

    const payload: CrearIncidenciaDto = {
      empleadoId: Number(val.empleadoId),
      tipoIncidencia: Number(val.tipoIncidencia),
      fechaInicio: val.fechaInicio,
      fechaFin: val.fechaFin,
      pagarPrimaVacacional: this.esVacaciones() ? Boolean(val.pagarPrimaVacacional) : false,
      folioImss: this.esIncapacidad() ? (val.folioImss || null) : null,
      comentarios: val.comentarios || null
    };

    this.nominaService.crearIncidencia(payload).subscribe({
      next: () => {
        this.toastService.showSuccess('Incidencia registrada correctamente');
        this.guardandoIncidencia.set(false);
        this.cerrarModalIncidencia();

        if (this.reporteGenerado() && this.filtroForm.valid) {
          this.generarNomina();
        }
      },
      error: (err) => {
        console.error(err);
        this.toastService.showError(err.error?.mensaje || 'Error al registrar la incidencia');
        this.guardandoIncidencia.set(false);
      }
    });
  }

  eliminarIncidencia(incidencia: IncidenciaResumenDto, nombreEmpleado: string): void {
    const ok = confirm(`¿Eliminar "${incidencia.nombreTipo}" (${incidencia.diasAplicados}d) de ${nombreEmpleado}?`);
    if (!ok) return;

    this.nominaService.eliminarIncidencia(incidencia.id).subscribe({
      next: () => {
        this.toastService.showSuccess('Incidencia eliminada');
        if (this.filtroForm.valid) {
          this.generarNomina();
        }
      },
      error: (err) => {
        console.error(err);
        this.toastService.showError('Error al eliminar la incidencia');
      }
    });
  }

  getBadgeClass(tipo: number): string {
    switch (tipo) {
      case 1: return 'bg-emerald-500/10 text-emerald-400 border-emerald-500/20';
      case 2: return 'bg-amber-500/10 text-amber-400 border-amber-500/20';
      case 3: return 'bg-purple-500/10 text-purple-400 border-purple-500/20';
      case 4: return 'bg-cyan-500/10 text-cyan-400 border-cyan-500/20';
      case 5: return 'bg-red-500/10 text-red-400 border-red-500/20';
      default: return 'bg-gray-500/10 text-gray-400 border-gray-500/20';
    }
  }

  imprimirReporte(): void {
    window.print();
  }
}