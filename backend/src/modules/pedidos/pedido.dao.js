import { createSupabaseClient, createSecretClient } from "../../config/database.js";
import { NotFoundError } from "../../errors/not-found.error.js";
import { BadRequestError } from "../../errors/bad-request.error.js";
import { ORDER_STATUS_TRANSITIONS } from "../../constants/order-status.enum.js";
import { STOCK_MOVEMENT_TYPE } from "../../constants/processing-status.enum.js";

/**
 * Acceso a `pedidos` e `items_pedido`.
 *
 * `precio_unitario` se congela al crear el item: los cambios de precio
 * del catálogo no alteran los pedidos ya registrados.
 */
export class PedidoDao {
  constructor(token) {
    this.token = token;
  }

  #client() {
    return this.token
      ? createSupabaseClient(this.token)
      : createSecretClient();
  }

  /**
   * @param {object} pedido cabecera ya mapeada a snake_case
   * @param {Array} items items con precio_unitario ya resuelto
   */
  async createConItems(pedido, items) {
    const client = this.#client();

    const args = {
      p_emprendimiento_id: pedido.emprendimiento_id,
      p_origen_tipo: pedido.origen_tipo,
      p_canal_id: pedido.canal_id ?? null,
      p_cliente_id: pedido.cliente_id ?? null,
      p_estado_cobro: pedido.estado_cobro ?? "PENDIENTE",
      p_modalidad_entrega: pedido.modalidad_entrega ?? null,
      p_fecha_prevista_entrega: pedido.fecha_prevista_entrega ?? null,
      p_direccion_entrega: pedido.direccion_entrega ?? null,
      p_hora_prevista_entrega: pedido.hora_prevista_entrega ?? null,
      p_medios_pago: pedido.medios_pago ?? [],
      p_subtotal: pedido.subtotal ?? 0,
      p_total: pedido.total ?? 0,
      p_observaciones: pedido.observaciones ?? null,
      p_requiere_revision: pedido.requiere_revision ?? false,
      p_items: items.map((item) => ({
        producto_id: item.producto_id,
        variante_id: item.variante_id ?? null,
        cantidad: item.cantidad,
        precio_unitario: item.precio_unitario,
        subtotal: item.subtotal,
      })),
    };

    const { data, error } = await client.rpc("crear_pedido_con_items", args);
    if (error) throw error;

    const result = typeof data === "string" ? JSON.parse(data) : data;
    const pedidoRow = result.pedido;
    const itemsRows = (result.items || []).map((i) => i);
    return { ...pedidoRow, items: itemsRows };
  }

  async findById(emprendimientoId, id, { conItems = true } = {}) {
    const columnas = conItems
      ? "*, items_pedido(*, productos(nombre), variantes(nombre)), clientes(id, nombre, apellido, telefono, direccion, email, condicion_comercial:condicion)"
      : "*";

    const { data, error } = await this.#client()
      .from("pedidos")
      .select(columnas)
      .eq("id", id)
      .eq("emprendimiento_id", emprendimientoId)
      .maybeSingle();

    if (error) throw error;
    if (!data) return null;

    if (conItems && data.items_pedido) {
      const { items_pedido, clientes, ...resto } = data;
      return {
        ...resto,
        items: items_pedido.map((item) => ({
          ...item,
          producto: item.productos ?? null,
          variante: item.variantes ?? null,
        })),
        cliente: clientes ?? null,
      };
    }

    const { items_pedido, clientes, ...resto } = data;
    return { ...resto, cliente: clientes ?? null };
  }

  async findByIdOrFail(emprendimientoId, id, opciones) {
    const pedido = await this.findById(emprendimientoId, id, opciones);
    if (!pedido) throw new NotFoundError(`Pedido ${id} no encontrado`);
    return pedido;
  }

  async list(
    emprendimientoId,
    {
      estado,
      requiere_revision,
      fecha_prevista_entrega,
      desde,
      hasta,
      cliente_id,
      cliente,
      busqueda,
      estado_cobro,
      limite = 50,
      offset = 0,
    } = {},
  ) {
    const numeroBusqueda = busqueda?.replace(/^#\s*/, "");
    const esNumeroPedido = numeroBusqueda && /^\d+$/.test(numeroBusqueda);
    const buscarCliente = cliente || (busqueda && !esNumeroPedido);
    let query = this.#client()
      .from("pedidos")
      .select(
        buscarCliente
          ? "*, clientes!inner(id, nombre, apellido, telefono, direccion, email, condicion_comercial:condicion)"
          : "*, clientes(id, nombre, apellido, telefono, direccion, email, condicion_comercial:condicion)",
      )
      .eq("emprendimiento_id", emprendimientoId);

    if (estado?.length) query = query.in("estado", estado);
    if (requiere_revision !== undefined) {
      query = query.eq("requiere_revision", requiere_revision);
    }
    if (fecha_prevista_entrega) {
      query = query.eq("fecha_prevista_entrega", fecha_prevista_entrega);
    } else {
      if (desde) query = query.gte("fecha_prevista_entrega", desde);
      if (hasta) query = query.lte("fecha_prevista_entrega", hasta);
    }
    if (cliente_id) query = query.eq("cliente_id", cliente_id);
    if (cliente) query = query.ilike("clientes.nombre", `%${cliente}%`);
    if (busqueda) {
      if (esNumeroPedido) {
        query = query.eq("numero", Number(numeroBusqueda));
      } else {
        query = query.ilike("clientes.nombre", `%${busqueda}%`);
      }
    }
    if (estado_cobro) query = query.eq("estado_cobro", estado_cobro);

    const { data, error } = await query
      .order("created_at", { ascending: false })
      .range(offset, offset + limite - 1);

    if (error) throw error;
    return (data || []).map(({ clientes, ...pedido }) => ({
      ...pedido,
      cliente: clientes ?? null,
    }));
  }

  /**
   * Cambia el estado validando la transición contra la máquina de estados.
   * @returns {Promise<object>} el pedido actualizado
   */
  async updateEstado(emprendimientoId, id, nuevoEstado, motivo = null) {
    const pedido = await this.findById(emprendimientoId, id, { conItems: false });
    if (!pedido) throw new NotFoundError(`Pedido ${id} no encontrado`);

    if (pedido.estado === nuevoEstado) return pedido;

    const permitidos = ORDER_STATUS_TRANSITIONS[pedido.estado] ?? [];
    if (!permitidos.includes(nuevoEstado)) {
      throw new BadRequestError(
        `Transición inválida: ${pedido.estado} -> ${nuevoEstado}. Permitido: ${
          permitidos.length ? permitidos.join(", ") : "ninguno (estado terminal)"
        }`
      );
    }

    const client = this.#client();
    let { data, error } = await client.rpc("cambiar_estado_pedido", {
      p_emprendimiento_id: emprendimientoId,
      p_pedido_id: id,
      p_nuevo_estado: nuevoEstado,
      p_motivo: motivo ?? null,
    });

    if (error?.code === "PGRST202") {
      ({ data, error } = await client.rpc("cambiar_estado_pedido", {
        p_emprendimiento_id: emprendimientoId,
        p_pedido_id: id,
        p_nuevo_estado: nuevoEstado,
      }));
    }

    if (error) {
      console.error("[PedidoDao.updateEstado] Error en Supabase:", error);
      throw new BadRequestError(
        error.message || "Error de base de datos al actualizar el estado"
      );
    }

    return data;
  }

  async updateEstadoCobro(emprendimientoId, id, estadoCobro) {
    const { data, error } = await this.#client()
      .from("pedidos")
      .update({ estado_cobro: estadoCobro, updated_at: new Date().toISOString() })
      .eq("id", id)
      .eq("emprendimiento_id", emprendimientoId)
      .select()
      .single();
    if (error) throw error;
    return data;
  }

  async updateDetails(emprendimientoId, id, details) {
    const cambios = {};
    for (const campo of [
      "cliente_id",
      "modalidad_entrega",
      "direccion_entrega",
      "fecha_prevista_entrega",
      "hora_prevista_entrega",
      "medios_pago",
    ]) {
      if (Object.hasOwn(details, campo)) cambios[campo] = details[campo];
    }

    const { data, error } = await this.#client()
      .from("pedidos")
      .update({ ...cambios, updated_at: new Date().toISOString() })
      .eq("id", id)
      .eq("emprendimiento_id", emprendimientoId)
      .select()
      .single();
    if (error) throw error;
    return data;
  }

  async updateRevision(emprendimientoId, id, { requiereRevision, observaciones }) {
    const { data, error } = await this.#client()
      .from("pedidos")
      .update({
        requiere_revision: requiereRevision,
        ...(observaciones ? { observaciones } : {}),
        updated_at: new Date().toISOString(),
      })
      .eq("id", id)
      .eq("emprendimiento_id", emprendimientoId)
      .select()
      .single();
    if (error) throw error;
    return data;
  }

  async itemsDe(pedidoId) {
    const { data, error } = await this.#client()
      .from("items_pedido")
      .select("*")
      .eq("pedido_id", pedidoId);
    if (error) throw error;
    return data || [];
  }

  async estadoStock(pedidoId) {
    const { data, error } = await this.#client()
      .from("movimientos_stock")
      .select("id, tipo")
      .eq("pedido_id", pedidoId);
    if (error) throw error;

    const tipos = (data || []).map((row) => row.tipo);
    return {
      reservado: tipos.includes(STOCK_MOVEMENT_TYPE.RESERVA_PEDIDO),
      restituido: tipos.includes(STOCK_MOVEMENT_TYPE.RESTITUCION_CANCELACION),
    };
  }

  async eventosDe(pedidoId) {
    const { data, error } = await this.#client()
      .from("eventos_mensajeria")
      .select("*")
      .eq("pedido_id", pedidoId)
      .order("created_at", { ascending: true });
    if (error) throw error;
    return data || [];
  }
}

export default PedidoDao;