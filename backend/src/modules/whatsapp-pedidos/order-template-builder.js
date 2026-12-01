// modules/whatsapp-pedidos/order-template-builder.js
//
// Construye la plantilla genérica (sin productos reales del catálogo) para
// sugerir al cliente. Stateless.

export class OrderTemplateBuilder {
  build() {
    return [
      "Para registrar tu pedido, respondé con este formato (copiá y completá):",
      "",
      "PEDIDO",
      "Items:",
      "- Producto: <nombre del producto> | Variante: <variante> | Cantidad: <número>",
      "Entrega: Retiro",
      "Nombre: <tu nombre>",
      "",
      "Campos opcionales: Dirección (si Entrega: Envío), Teléfono, Observaciones.",
      "Podés agregar más ítems repitiendo la línea que empieza con '-'.",
    ].join("\n");
  }

  buildValidationResponse(errors, modalidadesDisponibles) {
    const modalidades = Array.isArray(modalidadesDisponibles)
      ? modalidadesDisponibles
      : ["RETIRO", "ENVIO"];
    const modalidadEjemplo = modalidades.includes("RETIRO")
      ? "RETIRO"
      : modalidades.includes("ENVIO")
        ? "ENVIO"
        : null;
    const ejemploEntrega =
      modalidadEjemplo === "ENVIO"
        ? ["Entrega: Envío", "Dirección: <calle y altura>"]
        : modalidadEjemplo === "RETIRO"
          ? ["Entrega: Retiro"]
          : ["Entrega: <modalidad habilitada>"];
    const plantilla = [
      "PEDIDO",
      "Items:",
      "- Producto: <nombre del producto> | Variante: <si corresponde> | Cantidad: <número>",
      ...ejemploEntrega,
      "Nombre: <tu nombre>",
    ].join("\n");

    return [
      "No pudimos registrar tu pedido:",
      ...errors.map((error) => `- ${error}`),
      "",
      "Corregí los datos indicados y reenviá el pedido con este formato:",
      "",
      plantilla,
    ].join("\n");
  }
}

export default OrderTemplateBuilder;