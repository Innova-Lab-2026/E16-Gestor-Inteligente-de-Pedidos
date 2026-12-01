// modules/whatsapp-pedidos/order-template-validator.js
import { normalizeText } from "../../utils/normalize.js";

export class OrderTemplateValidator {
  constructor({ productoService, varianteService } = {}) {
    this.productoService = productoService;
    this.varianteService = varianteService;
  }

  validateDelivery(parsed, modalidadesDisponibles) {
    const errors = [];
    const modalidadesConfiguradas = Array.isArray(modalidadesDisponibles)
      ? modalidadesDisponibles.filter((modalidad) =>
          ["ENVIO", "RETIRO"].includes(modalidad)
        )
      : null;
    const etiquetasDisponibles = modalidadesConfiguradas
      ? modalidadesConfiguradas.map((modalidad) =>
          modalidad === "ENVIO" ? "Envío" : "Retiro"
        )
      : ["Envío", "Retiro"];
    const opcionesEntrega = etiquetasDisponibles.join(" o ");

    const entregaNorm = normalizeText(parsed.entrega);
    let modalidadEntrega = null;
    if (entregaNorm === "retiro") modalidadEntrega = "RETIRO";
    else if (entregaNorm === "envio") modalidadEntrega = "ENVIO";
    else if (!entregaNorm) {
      errors.push(
        opcionesEntrega
          ? `Falta el campo obligatorio "Entrega". Indicá ${opcionesEntrega}.`
          : 'Falta el campo obligatorio "Entrega", pero el local no tiene modalidades habilitadas.',
      );
    } else {
      errors.push(
        opcionesEntrega
          ? `Modalidad de entrega inválida: "${parsed.entrega}". El local acepta: ${opcionesEntrega}.`
          : `Modalidad de entrega inválida: "${parsed.entrega}". El local no tiene modalidades habilitadas.`,
      );
    }

    if (modalidadesConfiguradas?.length === 0) {
      errors.push("El emprendimiento no tiene modalidades de entrega habilitadas. Contactá al local para confirmar cómo recibir tu pedido.");
    } else if (
      modalidadEntrega &&
      modalidadesConfiguradas &&
      !modalidadesConfiguradas.includes(modalidadEntrega)
    ) {
      errors.push(
        `El local no ofrece ${modalidadEntrega === "ENVIO" ? "Envío" : "Retiro"}. Modalidad${etiquetasDisponibles.length > 1 ? "es" : ""} habilitada${etiquetasDisponibles.length > 1 ? "s" : ""}: ${opcionesEntrega}.`
      );
    }

    if (modalidadEntrega === "ENVIO" && !parsed.direccion?.trim()) {
      errors.push("Falta el campo Dirección para entrega por envío.");
    }

    return { modalidadEntrega, errores: errors };
  }

  async validate(emprendimientoId, parsed, modalidadesDisponibles) {
    const itemsNormalizados = [];
    const deliveryValidation = this.validateDelivery(
      parsed,
      modalidadesDisponibles
    );
    const errors = [...deliveryValidation.errores];

    if (!parsed.nombre || !parsed.nombre.trim()) {
      errors.push('Falta el campo obligatorio "Nombre".');
    }

    if (!parsed.items || parsed.items.length === 0) {
      errors.push("Falta al menos un ítem con Producto y Cantidad válidos.");
    }

    for (let i = 0; i < (parsed.items || []).length; i++) {
      const it = parsed.items[i];
      const idx = i + 1;

      if (!it.productoTexto || !it.productoTexto.trim()) {
        errors.push(`Ítem ${idx}: falta el nombre del producto.`);
        continue;
      }

      const cantidad = Number(it.cantidadTexto);
      if (!Number.isInteger(cantidad) || cantidad <= 0) {
        errors.push(`Ítem ${idx}: cantidad inválida (debe ser entero mayor a 0).`);
      }

      const resProd = await this.productoService.resolveFromChannel(
        emprendimientoId,
        { nombre: it.productoTexto }
      );

      if (resProd.estado === "faltante") {
        errors.push(`Ítem ${idx}: falta el nombre del producto.`);
        continue;
      }
      if (resProd.estado === "inexistente") {
        const disponibles = (resProd.candidatos || []).map((p) => p.nombre).join(", ");
        errors.push(`Ítem ${idx}: producto "${it.productoTexto}" no encontrado.${disponibles ? " Disponibles: " + disponibles : ""}`);
        continue;
      }
      if (resProd.estado === "ambiguo") {
        const nombres = resProd.candidatos.map((p) => p.nombre).join(", ");
        errors.push(`Ítem ${idx}: el nombre "${it.productoTexto}" es ambiguo (${resProd.candidatos.length} productos): ${nombres}.`);
        continue;
      }

      const producto = resProd.producto;

      const resolved = await this.varianteService.resolveFromChannel(producto, it.varianteTexto);
      let varianteId = null;
      if (resolved.estado === "faltante") {
        if (producto.tiene_variantes) {
          const variantes = await this.varianteService.list(emprendimientoId, producto.id);
          const nombres = variantes.map((v) => v.nombre).join(", ");
          errors.push(`Ítem ${idx}: falta la variante. Variantes válidas: ${nombres}.`);
          continue;
        }
      } else if (resolved.estado === "inexistente") {
        const variantes = await this.varianteService.list(emprendimientoId, producto.id);
        const nombres = variantes.map((v) => v.nombre).join(", ");
        errors.push(`Ítem ${idx}: ${resolved.motivo}. Variantes válidas: ${nombres}.`);
        continue;
      } else if (resolved.estado === "ambiguo") {
        const nombres = resolved.candidatos.map((v) => v.nombre).join(", ");
        errors.push(`Ítem ${idx}: variante ambigua (${resolved.candidatos.length}): ${nombres}.`);
        continue;
      } else if (resolved.estado === "resuelto") {
        varianteId = resolved.variante.id;
      }

      const itemErrors = errors.filter((e) => e.startsWith(`Ítem ${idx}:`));
      if (itemErrors.length === 0) {
        itemsNormalizados.push({
          productoId: producto.id,
          varianteId,
          cantidad,
          productoNombre: producto.nombre,
        });
      }
    }

    if (errors.length > 0) {
      return { valido: false, errores: errors, dataNormalizada: null };
    }

    return {
      valido: true,
      errores: [],
      dataNormalizada: {
        items: itemsNormalizados.map((it) => ({
          producto_id: it.productoId,
          variante_id: it.varianteId,
          cantidad: it.cantidad,
        })),
        modalidadEntrega: deliveryValidation.modalidadEntrega,
        direccion: parsed.direccion,
        nombre: parsed.nombre,
        telefono: parsed.telefono,
        observaciones: parsed.observaciones,
      },
    };
  }
}
