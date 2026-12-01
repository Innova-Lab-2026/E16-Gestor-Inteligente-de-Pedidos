import { describe, test } from "node:test";
import assert from "node:assert/strict";

import { CHANNEL_TYPE } from "../../src/constants/channel-type.enum.js";
import { PROCESSING_STATUS } from "../../src/constants/processing-status.enum.js";
import { EventoCanalService } from "../../src/modules/eventos-canal/evento-canal.service.js";
import { VarianteService } from "../../src/modules/variantes/variante.service.js";

const EMPRENDIMIENTO_ID = "11111111-1111-1111-1111-111111111111";
const CANAL_ID = "44444444-4444-4444-4444-444444444444";
const PRODUCTO_ID = "22222222-2222-2222-2222-222222222222";
const VARIANTE_ID = "33333333-3333-3333-3333-333333333333";

function buildService({ tieneVariantes, variantes = [] }) {
  const producto = {
    id: PRODUCTO_ID,
    nombre: "Red Velvet",
    precio: 1200,
    tiene_variantes: tieneVariantes,
  };
  const registro = { id: "evento-1" };
  const updates = [];
  const pedidos = [];
  const mensajes = [];

  const service = new EventoCanalService({
    canalService: {
      async resolverPorEvento() {
        return {
          id: CANAL_ID,
          tipo: CHANNEL_TYPE.WHATSAPP,
          emprendimiento_id: EMPRENDIMIENTO_ID,
          identificador_externo: "phone-number-id",
          whatsapp_conexion_id: "conexion-1",
        };
      },
    },
    eventoCanalDao: {
      async findByExternalId() {
        return null;
      },
      async create() {
        return registro;
      },
      async actualizarEstado(...args) {
        updates.push(args);
        return registro;
      },
    },
    pedidoService: {
      async createFromChannel(input) {
        pedidos.push(input);
        return { id: "pedido-1" };
      },
    },
    productoService: {
      async resolveFromChannel() {
        return { estado: "resuelto", producto };
      },
    },
    varianteService: new VarianteService({
      varianteDao: {
        async listByProducto() {
          return variantes;
        },
      },
    }),
    clienteService: {
      async findOrCreateFromChannel() {
        return { id: "cliente-1" };
      },
    },
    whatsAppConexionService: {
      async obtenerAccessToken() {
        return "access-token";
      },
    },
    whatsAppAdapter: {
      async sendMessage(message) {
        mensajes.push(message);
      },
    },
    intentDetector: { detect: () => false },
  });

  return { service, updates, pedidos, mensajes };
}

async function procesarPedido(service, { incluirVariante = true } = {}) {
  const item = incluirVariante
    ? "- Producto: Red Velvet | Variante: Sabor: Frutilla | Cantidad: 1"
    : "- Producto: Red Velvet | Cantidad: 1";

  return service.process({
    externalMessageId: "message-1",
    externalContactId: "wa_5491112345678",
    externalContactName: "Ana",
    text: [
      "PEDIDO",
      "Items:",
      item,
      "Entrega: Retiro",
      "Nombre: Ana",
    ].join("\n"),
    rawPayload: {},
  });
}

describe("EventoCanalService - pedidos WhatsApp con variantes", () => {
  test("conserva la variante resuelta al crear el pedido desde la plantilla", async () => {
    const variante = {
      id: VARIANTE_ID,
      producto_id: PRODUCTO_ID,
      nombre: "Frutilla",
    };
    const { service, updates, pedidos, mensajes } = buildService({
      tieneVariantes: true,
      variantes: [variante],
    });

    const result = await procesarPedido(service);

    assert.equal(result.pedido.id, "pedido-1");
    assert.equal(pedidos.length, 1);
    assert.equal(pedidos[0].dto.items[0].variante_id, VARIANTE_ID);
    assert.equal(pedidos[0].dto.items[0].producto_id, PRODUCTO_ID);
    assert.equal(updates[0][1], PROCESSING_STATUS.PROCESADO);
    assert.equal(updates[0][2], "pedido-1");
    assert.match(mensajes[0].texto, /Pedido recibido correctamente/);
  });

  test("crea el pedido con variante_id nulo para un producto sin variantes", async () => {
    const { service, pedidos, mensajes } = buildService({
      tieneVariantes: false,
    });

    const result = await procesarPedido(service, { incluirVariante: false });

    assert.equal(result.pedido.id, "pedido-1");
    assert.equal(pedidos[0].dto.items[0].variante_id, null);
    assert.match(mensajes[0].texto, /Pedido recibido correctamente/);
  });
});
