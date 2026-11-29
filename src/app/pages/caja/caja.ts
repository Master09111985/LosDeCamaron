import { Component, OnInit, inject, signal, computed } from '@angular/core';
import { CommonModule } from '@angular/common';
import { MatIconModule } from '@angular/material/icon';
import { FormsModule, FormBuilder, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { Router } from '@angular/router';

import { ComandaService } from '../../services/comanda.service';
import { MetodoPagoService } from '../../services/metodo-pago.service';
import { ToastService } from '../../services/toast.service';
import { CajaService } from '../../services/caja.service';
import { ProveedorService } from '../../services/proveedor.service';
import { AuthService } from '../../services/auth.service';

import { ComandaDto } from '../../interfaces/comanda.interface';
import { MetodoPagos } from '../../interfaces/metodo-pago.interface';

@Component({
  selector: 'app-caja',
  standalone: true,
  imports: [CommonModule, MatIconModule, FormsModule, ReactiveFormsModule],
  templateUrl: './caja.html',
  styleUrl: './caja.css',
})
export class Caja implements OnInit {
  
  // Inyecciones
  private comandaService = inject(ComandaService);
  private metodoPagoService = inject(MetodoPagoService);
  private cajaService = inject(CajaService);
  private proveedorService = inject(ProveedorService);
  private toastService = inject(ToastService);
  private authService = inject(AuthService);
  private router = inject(Router);
  private fb = inject(FormBuilder);

  // Estados Base
  comandaParaImprimir = signal<ComandaDto | null>(null);
  comandaParaEmplatado = signal<ComandaDto | null>(null);
  comandasPorCobrar = signal<ComandaDto[]>([]);
  metodosPagoDb = signal<MetodoPagos[]>([]);
  proveedoresDb = signal<any[]>([]); 
  cargando = signal<boolean>(false);
  procesando = signal<boolean>(false);

  // --- SEÑALES PARA EL TICKET FINAL DEL CLIENTE ---
  datosTicketCliente = signal<any>(null);
  fechaImpresionCliente = signal<Date>(new Date());

  // Estados de Caja (Turnos)
  get usuarioIdActual(): number {
    const usuario = this.authService.usuarioActual();
    if (usuario && usuario.id) {
      return Number(usuario.id);
    }
    
    const usuarioSession = sessionStorage.getItem('usuario');
    if (usuarioSession) {
      const userParsed = JSON.parse(usuarioSession);
      if (userParsed && userParsed.id) {
        return Number(userParsed.id);
      }
    }
    
    return 0; 
  }

  turnoActual = signal<any | null>(null);
  ticketGenerado = signal<any | null>(null);
  requiereAperturaPosterior = signal<boolean>(false);
  
  // Modales
  modalApertura = signal<boolean>(false);
  modalProveedor = signal<boolean>(false);
  modalCorte = signal<boolean>(false);

  // Estados de Selección (Cobro Simple y Mixto)
  comandaSeleccionada = signal<ComandaDto | null>(null);
  metodoPagoSeleccionado = signal<number | null>(null);
  efectivoRecibido = signal<number | null>(null);

  esCobroMixto = signal<boolean>(false);
  combinacionMixta = signal<'tarjeta-efectivo' | 'tarjeta-transferencia' | 'transferencia-efectivo' | null>(null);
  montoMixto1 = signal<number | null>(null); // Monto del primer método (Tarjeta o Transferencia)
  montoMixto2 = signal<number | null>(null); // Monto del segundo método (Efectivo o Transferencia)

  // ==========================================
  // FORMULARIOS REACTIVOS
  // ==========================================
  fondoForm: FormGroup = this.fb.group({
    fondoInicial: ['', [Validators.required, Validators.min(0)]]
  });

  proveedorForm: FormGroup = this.fb.group({
    proveedorId: ['', Validators.required],
    monto: ['', [Validators.required, Validators.min(1)]],
    supervisorUsuario: ['', Validators.required],
    supervisorPassword: ['', Validators.required]
  });

  corteForm: FormGroup = this.fb.group({
    efectivoReportado: ['', [Validators.required, Validators.min(0)]],
    supervisorUsuario: ['', Validators.required],
    supervisorPassword: ['', Validators.required]
  });

  // ==========================================
  // INICIALIZACIÓN Y CARGA DE DATOS
  // ==========================================
  ngOnInit(): void {
    this.verificarTurno();
    this.cargarMetodosPago();
    this.cargarProveedores();
  }

  verificarTurno(): void {
    const cajeroId = this.usuarioIdActual;
    
    // Barrera para esperar a que el usuario termine de cargarse en memoria
    if (cajeroId === 0) {
      console.warn('ID de cajero es 0. Retrasando verificación...');
      setTimeout(() => this.verificarTurno(), 300);
      return;
    }

    this.cargando.set(true);
    console.log(`Buscando turno en SOMEE para el cajero ID: ${cajeroId}`);

    this.cajaService.getTurnoAbierto(cajeroId).subscribe({
      next: (turno: any) => {
        console.log('Turno encontrado en BD:', turno);
        
        // 1. Detectar el ID y la fecha sin importar mayúsculas/minúsculas de C#
        const idTurno = turno?.id ?? turno?.Id ?? turno?.turnoId ?? turno?.TurnoId;
        const fechaApertura = turno?.fechaApertura ?? turno?.FechaApertura;

        // Validamos que sea un objeto de turno real
        if (turno && idTurno) {
          // 2. Normalizar el objeto
          const turnoNormalizado = { ...turno, id: idTurno, fechaApertura };

          this.turnoActual.set(turnoNormalizado);
          this.cargarComandas();
          this.modalApertura.set(false);
        } else {
          this.modalApertura.set(true);
        }
        this.cargando.set(false);
      },
      error: (err) => {
        console.error('Error devuelto por C#:', err);
        
        if (err.status === 404 || err.status === 400) {
          this.modalApertura.set(true);
        } else {
          this.toastService.showError('Error al contactar con la base de datos de caja.');
        }
        this.cargando.set(false);
      }
    });
  }

  cargarComandas(): void {
    this.cargando.set(true);
    this.comandaService.getComandas().subscribe({
      next: (comandas: any[]) => {
        const entregadas: ComandaDto[] = comandas
          .filter(c => c.estado === 'Entregado')
          .map(c => ({
            ...c,
            clienteNombre: c.clienteNombre ?? c.ClienteNombre ?? c.cliente?.nombre ?? c.Cliente?.Nombre,
            clienteTelefono: c.clienteTelefono ?? c.ClienteTelefono ?? c.cliente?.telefono ?? c.Cliente?.Telefono,
            clienteDireccion: c.clienteDireccion ?? c.ClienteDireccion ?? c.direccionEntrega ?? c.cliente?.direccion ?? c.Cliente?.Direccion,
            clienteReferencias: c.clienteReferencias ?? c.ClienteReferencias ?? c.cliente?.referencias ?? c.Cliente?.Referencias,
            nombreClienteLlevar: c.nombreClienteLlevar ?? c.NombreClienteLlevar,
            plataformaNombre: c.plataformaNombre ?? c.PlataformaNombre ?? c.plataforma?.nombre ?? c.Plataforma?.Nombre
          }));

        this.comandasPorCobrar.set(entregadas);
        this.cargando.set(false);
      },
      error: () => {
        this.toastService.showError('Error al cargar las comandas');
        this.cargando.set(false);
      }
    });
  }

  cargarMetodosPago(): void {
    this.metodoPagoService.getMetodosPagoActivos().subscribe(data => this.metodosPagoDb.set(data));
  }

  cargarProveedores(): void {
    this.proveedorService.getProveedores().subscribe(data => this.proveedoresDb.set(data));
  }

  // ==========================================
  // VALIDACIÓN DE CIERRE DIARIO (COMPUTEDS)
  // ==========================================
  turnoEsDeDiaAnterior = computed(() => {
    const turno = this.turnoActual();
    if (!turno || !turno.fechaApertura) return false;

    const apertura = new Date(turno.fechaApertura);
    if (isNaN(apertura.getTime())) return false;

    const hoy = new Date();
    const inicioHoy = new Date(hoy.getFullYear(), hoy.getMonth(), hoy.getDate());
    const inicioApertura = new Date(apertura.getFullYear(), apertura.getMonth(), apertura.getDate());

    return inicioApertura < inicioHoy;
  });

  fechaCierreCorrespondiente = computed(() => {
    const turno = this.turnoActual();
    if (!turno || !turno.fechaApertura) return new Date();

    if (this.turnoEsDeDiaAnterior()) {
      const apertura = new Date(turno.fechaApertura);
      // 23:59:59 del mismo día en que se abrió el turno olvidado
      return new Date(apertura.getFullYear(), apertura.getMonth(), apertura.getDate(), 23, 59, 59);
    }

    return new Date();
  });

  // Formatea fecha local como "YYYY-MM-DDTHH:mm:ss" sin desplazarla a UTC
  private formatearFechaLocalISO(fecha: Date): string {
    const pad = (n: number) => n.toString().padStart(2, '0');
    return `${fecha.getFullYear()}-${pad(fecha.getMonth() + 1)}-${pad(fecha.getDate())}T${pad(fecha.getHours())}:${pad(fecha.getMinutes())}:${pad(fecha.getSeconds())}`;
  }

  // ==========================================
  // LÓGICA REACTIVA DE COBRO (COMPUTEDS)
  // ==========================================
  metodosPagoPermitidos = computed(() => {
    const comanda = this.comandaSeleccionada();
    const metodos = this.metodosPagoDb();
    if (!comanda) return [];

    const tipo = comanda.tipoPedido; 
    
    return metodos.filter(m => {
      const nombre = m.nombre.toLowerCase();
      if (tipo === 'Plataforma') return nombre.includes('efectivo') || nombre.includes('tarjeta');
      if (tipo === 'Domicilio') return nombre.includes('efectivo') || nombre.includes('transferencia');
      return true; 
    });
  });

  private obtenerIdMetodoPorNombre(palabraClave: string): number | null {
    const metodo = this.metodosPagoDb().find(m => m.nombre.toLowerCase().includes(palabraClave.toLowerCase()));
    return metodo ? metodo.id : null;
  }

  esEfectivo = computed(() => {
    if (this.esCobroMixto()) {
      const comb = this.combinacionMixta();
      return comb === 'tarjeta-efectivo' || comb === 'transferencia-efectivo';
    }
    const metodoId = this.metodoPagoSeleccionado();
    const metodo = this.metodosPagoDb().find(m => m.id === metodoId);
    return metodo ? metodo.nombre.toLowerCase().includes('efectivo') : false;
  });

  cambio = computed(() => {
    const recibido = this.efectivoRecibido() || 0;
    if (this.esCobroMixto()) {
      const montoEfectivoACobrar = this.montoMixto2() || 0;
      return recibido > montoEfectivoACobrar ? recibido - montoEfectivoACobrar : 0;
    }
    const total = this.comandaSeleccionada()?.total || 0;
    return recibido > total ? recibido - total : 0;
  });

  cobroValido = computed(() => {
    const comanda = this.comandaSeleccionada();
    if (!comanda) return false;

    if (!this.esCobroMixto()) {
      if (!this.metodoPagoSeleccionado()) return false;
      if (this.esEfectivo() && (this.efectivoRecibido() || 0) < comanda.total) return false;
      return true;
    } else {
      if (!this.combinacionMixta()) return false;
      const m1 = Number(this.montoMixto1() || 0);
      const m2 = Number(this.montoMixto2() || 0);
      const sumaExacta = Math.abs((m1 + m2) - comanda.total) < 0.01;
      if (!sumaExacta || m1 <= 0 || m2 <= 0) return false;
      if (this.esEfectivo() && (this.efectivoRecibido() || 0) < m2) return false;
      return true;
    }
  });

  generarTextoMetodoPago(): string {
    if (!this.esCobroMixto()) {
      const mp = this.metodosPagoDb().find(m => m.id === this.metodoPagoSeleccionado());
      return mp ? mp.nombre : 'No especificado';
    } else {
      const comb = this.combinacionMixta();
      if (comb === 'tarjeta-efectivo') return `Tarjeta: $${this.montoMixto1()} / Efectivo: $${this.montoMixto2()}`;
      if (comb === 'tarjeta-transferencia') return `Tarjeta: $${this.montoMixto1()} / Transf: $${this.montoMixto2()}`;
      if (comb === 'transferencia-efectivo') return `Transf: $${this.montoMixto1()} / Efectivo: $${this.montoMixto2()}`;
      return 'Pago Mixto';
    }
  }

  // ==========================================
  // ACCIONES DE COBRO
  // ==========================================
  seleccionarComanda(comanda: ComandaDto): void {
    this.comandaSeleccionada.set(comanda);
    this.metodoPagoSeleccionado.set(null); 
    this.efectivoRecibido.set(null);
    this.esCobroMixto.set(false);
    this.combinacionMixta.set(null);
    this.montoMixto1.set(null);
    this.montoMixto2.set(null);
  }

  activarModoCobro(mixto: boolean): void {
    this.esCobroMixto.set(mixto);
    this.metodoPagoSeleccionado.set(null);
    this.combinacionMixta.set(null);
    this.montoMixto1.set(null);
    this.montoMixto2.set(null);
    this.efectivoRecibido.set(null);
  }

  seleccionarCombinacionMixta(comb: 'tarjeta-efectivo' | 'tarjeta-transferencia' | 'transferencia-efectivo'): void {
    this.combinacionMixta.set(comb);
    const total = this.comandaSeleccionada()?.total || 0;
    const mitad = Number((total / 2).toFixed(2));
    this.montoMixto1.set(mitad);
    this.montoMixto2.set(Number((total - mitad).toFixed(2)));
    this.efectivoRecibido.set(null);
  }

  actualizarMontoMixto1(valor: number): void {
    const total = this.comandaSeleccionada()?.total || 0;
    const m1 = Math.max(0, Math.min(Number(valor || 0), total));
    this.montoMixto1.set(m1);
    this.montoMixto2.set(Number((total - m1).toFixed(2)));
  }

  actualizarMontoMixto2(valor: number): void {
    const total = this.comandaSeleccionada()?.total || 0;
    const m2 = Math.max(0, Math.min(Number(valor || 0), total));
    this.montoMixto2.set(m2);
    this.montoMixto1.set(Number((total - m2).toFixed(2)));
  }

  // ==========================================
  // ACCIONES PARA LA IMPRESIÓN MANUAL
  // ==========================================
  cerrarModalImpresion(): void {
    this.comandaParaImprimir.set(null);
    this.comandaParaEmplatado.set(null);
    this.ticketGenerado.set(null);
  }

  cerrarModalImpresionComanda(): void {
    this.comandaParaImprimir.set(null);
  }

  cerrarModalImpresionEmplatado(): void {
    this.comandaParaEmplatado.set(null);
  }

  cerrarModalImpresionCorte(): void {
    this.ticketGenerado.set(null);

    // Si venía de un cierre extemporáneo, abre automáticamente la apertura para el turno de hoy
    if (this.requiereAperturaPosterior()) {
      this.requiereAperturaPosterior.set(false);
      this.fondoForm.reset();
      this.modalApertura.set(true);
    }
  }

  ejecutarImpresion(): void {
    window.print();
  }

  imprimirTicketComanda(comanda: ComandaDto, event: Event): void {
    event.stopPropagation();
    this.ticketGenerado.set(null);
    this.comandaParaEmplatado.set(null);
    this.comandaParaImprimir.set(comanda);
  }

  imprimirTicketEmplatado(comanda: ComandaDto, event: Event): void {
    event.stopPropagation();
    this.ticketGenerado.set(null);
    this.comandaParaImprimir.set(null);
    this.comandaParaEmplatado.set(comanda);
  }

  getPlatosUnicos(comanda: ComandaDto): number[] {
    if (!comanda?.detalles) return [];
    return [...new Set(comanda.detalles.map(d => d.numeroPlato || 1))].sort((a, b) => a - b);
  }

  getDetallesPorPlato(comanda: ComandaDto, platoNum: number) {
    if (!comanda?.detalles) return [];
    return comanda.detalles.filter(d => (d.numeroPlato || 1) === platoNum);
  }

  procesarCobro(): void {
    if (this.turnoEsDeDiaAnterior()) {
      this.toastService.showWarning('Debes cerrar el turno del día anterior antes de cobrar.');
      return;
    }

    const comanda = this.comandaSeleccionada();
    if (!comanda || !this.turnoActual() || !this.cobroValido()) {
      this.toastService.showError('Verifique los montos y el método de pago seleccionado');
      return;
    }

    let payload: any;

    if (!this.esCobroMixto()) {
      payload = { 
        comandaId: comanda.id, 
        metodoPagoId: this.metodoPagoSeleccionado(), 
        usuarioCajeroId: this.usuarioIdActual 
      };
    } else {
      const comb = this.combinacionMixta();
      const idEfectivo = this.obtenerIdMetodoPorNombre('efectivo') || 1;
      const idTarjeta = this.obtenerIdMetodoPorNombre('tarjeta') || 2;
      const idTransferencia = this.obtenerIdMetodoPorNombre('transferencia') || 3;

      let metodo1Id = idTarjeta;
      let metodo2Id = idEfectivo;

      if (comb === 'tarjeta-efectivo') {
        metodo1Id = idTarjeta;
        metodo2Id = idEfectivo;
      } else if (comb === 'tarjeta-transferencia') {
        metodo1Id = idTarjeta;
        metodo2Id = idTransferencia;
      } else if (comb === 'transferencia-efectivo') {
        metodo1Id = idTransferencia;
        metodo2Id = idEfectivo;
      }

      payload = {
        comandaId: comanda.id,
        metodoPagoId: metodo1Id,
        usuarioCajeroId: this.usuarioIdActual,
        pagos: [
          { metodoPagoId: metodo1Id, monto: Number(this.montoMixto1()) },
          { metodoPagoId: metodo2Id, monto: Number(this.montoMixto2()) }
        ]
      };
    }

    this.procesando.set(true);

    this.cajaService.cobrarComanda(payload).subscribe({
      next: () => {
        this.toastService.showSuccess(`¡Orden #${comanda.id} cobrada exitosamente!`);
        
        // 1. PREPARAR TICKET DEL CLIENTE ANTES DE LIMPIAR
        this.fechaImpresionCliente.set(new Date());
        this.datosTicketCliente.set({
          id: comanda.id,
          tipoPedidoLabel: comanda.tipoPedido,
          numeroMesa: comanda.numeroMesa,
          cliente: comanda.clienteNombre || comanda.nombreClienteLlevar,
          detalles: comanda.detalles, 
          subtotal: comanda.subtotal,
          total: comanda.total,
          metodoPago: this.generarTextoMetodoPago(),
          efectivoRecibido: this.esEfectivo() ? this.efectivoRecibido() : null,
          cambio: this.esEfectivo() ? this.cambio() : null
        });

        // 2. DISPARAR IMPRESIÓN (Pequeño retraso para que Angular dibuje el DOM)
        setTimeout(() => {
          window.print();

          // 3. LIMPIEZA DESPUÉS DEL TICKET
          this.comandasPorCobrar.update(lista => lista.filter(c => c.id !== comanda.id));
          this.comandaSeleccionada.set(null);
          this.datosTicketCliente.set(null);
          this.procesando.set(false);
        }, 200);
      },
      error: (err) => {
        console.error(err);
        this.toastService.showError('Error al procesar el cobro');
        this.procesando.set(false);
      }
    });
  }

  // ==========================================
  // ACCIONES DE TURNOS Y AUDITORÍA
  // ==========================================
  abrirTurno(): void { 
    if (this.fondoForm.invalid) { 
      this.fondoForm.markAllAsTouched(); 
      return; 
    }

    if (this.usuarioIdActual === 0) {
      this.toastService.showError('Error de sesión: No se identificó al cajero. Vuelve a iniciar sesión.');
      return;
    }
  
    this.procesando.set(true);
    const payload = {
      usuarioCajeroId: this.usuarioIdActual,
      fondoInicial: Number(this.fondoForm.value.fondoInicial) 
    };
  
    this.cajaService.abrirTurno(payload).subscribe({
      next: (turno: any) => {
        const idTurno = turno?.id ?? turno?.Id ?? turno?.turnoId ?? turno?.TurnoId;
        const fechaApertura = turno?.fechaApertura ?? turno?.FechaApertura ?? new Date().toISOString();
        const turnoNormalizado = { ...turno, id: idTurno, fechaApertura };

        this.turnoActual.set(turnoNormalizado);
        this.modalApertura.set(false);
        this.cargarComandas();
        this.toastService.showSuccess('Caja abierta exitosamente');
        this.procesando.set(false);
      },
      error: (err) => {
        console.error(err);
        const msg = err.error?.mensaje || err.error || 'Error al abrir la caja';
        this.toastService.showError(msg);
        this.procesando.set(false);
      }
    });
  }

  abrirModalProveedor() { 
    if (this.turnoEsDeDiaAnterior()) {
      this.toastService.showWarning('Debes cerrar el turno del día anterior antes de registrar pagos a proveedores.');
      return;
    }
    this.proveedorForm.reset(); 
    this.modalProveedor.set(true); 
  }
  
  pagarProveedor(): void {
    if (this.turnoEsDeDiaAnterior()) {
      this.toastService.showWarning('Debes cerrar el turno del día anterior primero.');
      return;
    }

    if (this.proveedorForm.invalid) {
      this.proveedorForm.markAllAsTouched();
      return;
    }

    this.procesando.set(true);
    const payload = { 
      turnoId: this.turnoActual().id, 
      ...this.proveedorForm.value 
    };

    this.cajaService.pagarProveedor(payload).subscribe({
      next: () => {
        this.toastService.showSuccess('Pago a proveedor registrado y autorizado');
        this.modalProveedor.set(false);
        this.procesando.set(false);
      },
      error: (err) => {
        console.error(err);
        
        if (err.status === 401) {
          this.toastService.showWarning('Credenciales no autorizadas para pagar a proveedores.');
        } else {
          this.toastService.showError(err.error || 'Ocurrió un error al procesar el pago.');
        }
        
        this.procesando.set(false);
      }
    });
  }

  cancelarApertura(): void {
    this.modalApertura.set(false);
    this.fondoForm.reset();
    this.router.navigate(['/']); 
  }

  abrirModalCorte() { 
    this.corteForm.reset(); 
    this.modalCorte.set(true); 
  }

  cerrarCaja(): void {
    if (this.corteForm.invalid) { 
      this.corteForm.markAllAsTouched(); 
      return; 
    }
  
    this.procesando.set(true);
    const eraExtemporaneo = this.turnoEsDeDiaAnterior();

    const payload: any = { 
      turnoId: this.turnoActual().id, 
      ...this.corteForm.value,
      efectivoReportado: Number(this.corteForm.value.efectivoReportado)
    };

    // Si el turno es de un día anterior, mandamos la fecha correspondiente (23:59:59 de ese día)
    if (eraExtemporaneo) {
      payload.fechaCierre = this.formatearFechaLocalISO(this.fechaCierreCorrespondiente());
    }
  
    this.cajaService.cerrarTurno(payload).subscribe({
      next: (ticket) => {
        this.toastService.showSuccess(
          eraExtemporaneo 
            ? 'Corte pendiente cerrado. Ya puedes abrir el turno de hoy.' 
            : 'Caja cuadrada y cerrada exitosamente'
        );
        
        this.comandaParaImprimir.set(null);
        this.comandaParaEmplatado.set(null);
        this.requiereAperturaPosterior.set(eraExtemporaneo);
        this.ticketGenerado.set(ticket); 
        
        this.modalCorte.set(false);
        this.turnoActual.set(null);
        this.procesando.set(false);
      },
      error: (err) => {
        console.error(err);
        
        if (err.status === 401) {
          this.toastService.showWarning('Credenciales no autorizadas para el corte de caja.');
        } else if (err.status === 400) {
          this.toastService.showWarning(err.error || 'No se puede realizar el corte de caja.');
        } else {
          this.toastService.showError('Ocurrió un error inesperado al procesar el corte.');
        }
        
        this.procesando.set(false);
      }
    });
  }
}