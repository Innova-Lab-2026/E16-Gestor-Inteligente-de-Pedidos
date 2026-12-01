import { BadRequestError } from "../../errors/bad-request.error.js";
import { NotFoundError } from "../../errors/not-found.error.js";
import { ORDER_STATUS } from "../../constants/order-status.enum.js";
import { ORDER_ORIGIN as ORIGIN } from "../../constants/order-origin.enum.js";
import { PedidoDao } from "./pedido.dao.js";
import { ProductoService } from "../productos/producto.service.js";
import { VarianteService } from "../variantes/variante.service.js";
import { ClienteService } from "../clientes/cliente.service.js";
import { StockService } from "../stock/stock.service.js";
import { toPedidoResponse } from "./dtos/order-response.dto.js";

function fechaActualArgentina() {
  const partes = new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Argentina/Buenos_Aires",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(new Date());
  const valores = Object.fromEntries(
    partes.map(({ type, value }) => [type, value])
  );
  return `${valores.year}-${valores.month}-${valores.day}`;
}

/**
 * Núcleo del dominio de pedidos.
 *
 * createManual() y createFromChannel() terminan creando la misma
 * entidad Pedido; lo único que cambia es cómo se obtiene la
 * información inicial. Ninguno de los dos menciona un proveedor.
 */
export class PedidoService {
  /**
   * @param {object} [deps]
   */
  constructor({
    pedidoDao,
    productoService,
    varianteService,
    clienteService,
    stockService,
    token,
  } = {}) {
    this.pedidoDao = pedidoDao || new PedidoDao(token);
    this.productoService = productoService || new ProductoService({ token });
    this.varianteService = varianteService || new VarianteService({ token });
    this.clienteService = clienteService || new ClienteService({ token });
    this.stockService = stockService || new StockService({ token });
  }

  /**
   * Resuelve los precios unitarios congelándolos y calcula subtotales.
   * @param {string} emprendimientoId
   * @param {Array} items
   * @returns {Promise<{ items: Array, subtotal: number, total: number }>}
   */
  async calcularItems(emprendimientoId, items) {
    const resueltos = [];

    for (const item of items) {
      const producto = await this.productoService.getById(
        emprendimientoId,
        item.producto_id
      );

      let variante = null;
      if (item.variante_id) {
        variante = await this.varianteService.getById(item.variante_id);
        if (variante.producto_id !== producto.id) {
          throw new BadRequestError(
            `La variante ${variante.id} no pertenece al producto ${producto.nombre}`
          );
        }
      } else if (producto.tiene_variantes) {
        throw new BadRequestError(
          `El producto "${producto.nombre}" tiene variantes: indicá 'variante_id'`
        );
      }

      const precioUnitario = item.precio_unitario ?? Number(producto.precio);
      const subtotal = Number(
        (precioUnitario * item.cantidad).toFixed(2)
      );

      resueltos.push({
        producto_id: producto.id,
        variante_id: variante?.id ?? null,
        cantidad: item.cantidad,
        precio_unitario: precioUnitario,
        subtotal,
      });
    }

    const subtotal = Number(
      resueltos.reduce((acc, item) => acc + item.subtotal, 0).toFixed(2)
    );

    return { items: resueltos, subtotal, total: subtotal };
  }

  /**
   * Núcleo de creación compartido por ambos orígenes.
   * @param {object} params
   * @param {string} params.emprendimientoId
   * @param {'MANUAL'|'CANAL'} params.origen
   * @param {string|null} params.canalId
   * @param {object} params.dto
   */
  async #crear({ emprendimientoId, origen, canalId, dto }) {
    // Regla del dominio: un pedido MANUAL nunca tiene canal.
    if (origen === ORIGIN.MANUAL && canalId) {
      throw new BadRequestError(
        "Un pedido manual no puede tener canal_id (debe ser NULL)"
      );
    }
    if (origen === ORIGIN.CANAL && !canalId) {
      throw new BadRequestError("Un pedido de canal exige canal_id");
    }

    let clienteId = dto.cliente_id ?? null;
    if (clienteId) {
      // Verifica pertenencia al tenant antes de associar.
      await this.clienteService.getById(emprendimientoId, clienteId);
    }

    // Un pedido que requiere revisión puede no tener items identificados.
    const itemsEntrantes = Array.isArray(dto.items) ? dto.items : [];
    const requiereRevision = Boolean(dto.requiere_revision);

    if (itemsEntrantes.length === 0 && !requiereRevision) {
      throw new BadRequestError("El pedido debe tener al menos un item");
    }

    const { items, subtotal, total } = itemsEntrantes.length
      ? await this.calcularItems(emprendimientoId, itemsEntrantes)
      : { items: [], subtotal: 0, total: 0 };

    const cabecera = {
      emprendimiento_id: emprendimientoId,
      cliente_id: clienteId,
      origen_tipo: origen,
      canal_id: origen === ORIGIN.CANAL ? canalId : null,
      estado: ORDER_STATUS.RECIBIDO,
      estado_cobro: dto.estado_cobro,
      modalidad_entrega: dto.modalidad_entrega ?? null,
      fecha_prevista_entrega: dto.fecha_prevista_entrega ?? null,
      direccion_entrega: dto.direccion_entrega ?? null,
      hora_prevista_entrega: dto.hora_prevista_entrega ?? null,
      medios_pago: dto.medios_pago ?? [],
      subtotal,
      total,
      observaciones: requiereRevision
        ? [dto.observaciones, `REVISAR: ${dto.motivo_revision ?? "sin detalle"}`]
            .filter(Boolean)
            .join(" | ")
        : dto.observaciones ?? null,
      requiere_revision: requiereRevision,
    };

    // La cabecera y sus items se escriben juntos; el stock se reserva
    // cuando el pedido pasa a EN_PREPARACION.
    return this.pedidoDao.createConItems(cabecera, items);
  }

  /**
   * Pedido creado a mano por el emprendimiento. No reserva stock hasta iniciar
   * la preparación.
   * @param {{ emprendimientoId: string, dto: object }} params
   */
  async createManual({ emprendimientoId, dto }) {
    return this.#crear({
      emprendimientoId,
      origen: ORIGIN.MANUAL,
      canalId: null,
      dto,
    });
  }

  /**
   * Pedido generado desde un evento de canal ya normalizado.
   * El módulo de canales y el adapter no participan de esta decisión.
   * @param {{ emprendimientoId: string, canalId: string, dto: object }} params
   */
  async createFromChannel({ emprendimientoId, canalId, dto }) {
    const fechaPrevista =
      typeof dto.fecha_prevista_entrega === "string" &&
      dto.fecha_prevista_entrega.trim()
        ? dto.fecha_prevista_entrega
        : fechaActualArgentina();

    return this.#crear({
      emprendimientoId,
      origen: ORIGIN.CANAL,
      canalId,
      dto: { ...dto, fecha_prevista_entrega: fechaPrevista },
    });
  }

  async list(emprendimientoId, filtros) {
    return this.pedidoDao.list(emprendimientoId, filtros);
  }

  async getById(emprendimientoId, id) {
    const pedido = await this.pedidoDao.findByIdOrFail(emprendimientoId, id);
    return toPedidoResponse(pedido);
  }

  async updateDetails({ emprendimientoId, id, dto }) {
    await this.pedidoDao.findByIdOrFail(emprendimientoId, id, {
      conItems: false,
    });
    if (dto.cliente_id) {
      await this.clienteService.getById(emprendimientoId, dto.cliente_id);
    }
    return this.pedidoDao.updateDetails(emprendimientoId, id, dto);
  }

  /**
   * Cambia el estado validando la transición contra la máquina de estados.
   * @param {{ emprendimientoId: string, id: string, estado: string }} params
   */
  async changeStatus({ emprendimientoId, id, estado, motivo }) {
    const pedido = await this.pedidoDao.findByIdOrFail(
      emprendimientoId,
      id
    );

    if (
      pedido.estado === ORDER_STATUS.RECIBIDO &&
      estado === ORDER_STATUS.EN_PREPARACION
    ) {
      const { reservado } = await this.pedidoDao.estadoStock(id);
      if (!reservado) {
        await this.stockService.reservarPedido({
          emprendimientoId,
          pedidoId: id,
          items: (pedido.items ?? []).map((item) => ({
            productoId: item.producto_id,
            varianteId: item.variante_id,
            cantidad: item.cantidad,
          })),
        });
      }
    }

    const actualizado = await this.pedidoDao.updateEstado(
      emprendimientoId,
      id,
      estado,
      motivo
    );

    return actualizado;
  }

  async changePaymentStatus({ emprendimientoId, id, estado_cobro }) {
    await this.pedidoDao.findByIdOrFail(emprendimientoId, id, {
      conItems: false,
    });
    return this.pedidoDao.updateEstadoCobro(
      emprendimientoId,
      id,
      estado_cobro
    );
  }

  /** Marca el pedido como revisado o pendiente de revisión desde el panel. */
  async setRevision({ emprendimientoId, id, requiere_revision, observaciones }) {
    await this.pedidoDao.findByIdOrFail(emprendimientoId, id, {
      conItems: false,
    });
    return this.pedidoDao.updateRevision(emprendimientoId, id, {
      requiereRevision: requiere_revision,
      observaciones,
    });
  }

  async movimientosDe(emprendimientoId, id) {
    await this.pedidoDao.findByIdOrFail(emprendimientoId, id, {
      conItems: false,
    });
    return this.stockService.movimientosDePedido(id);
  }

  async eventosDe(emprendimientoId, id) {
    await this.pedidoDao.findByIdOrFail(emprendimientoId, id, {
      conItems: false,
    });
    return this.pedidoDao.eventosDe(id);
  }

}

export default PedidoService;
