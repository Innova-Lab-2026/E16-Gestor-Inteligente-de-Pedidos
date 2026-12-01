import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import express from "express";

import { ChannelAdapterFactory } from "../../src/adapters/channel-adapter.factory.js";
import { CHANNEL_TYPE } from "../../src/constants/channel-type.enum.js";
import { integrations } from "../../src/config/integrations.js";
import { EventoCanalService } from "../../src/modules/eventos-canal/evento-canal.service.js";
import { PedidoService } from "../../src/modules/pedidos/pedido.service.js";
import { errorMiddleware } from "../../src/middlewares/error.middleware.js";
import { validateWhatsAppSignature } from "../../src/routes/webhooks.routes.js";
import { WebhookController } from "../../src/webhooks/webhook.controller.js";
import { WebhookService } from "../../src/webhooks/webhook.service.js";

const EMPRENDIMIENTO_ID = "11111111-1111-1111-1111-111111111111";
const CANAL_ID = "44444444-4444-4444-4444-444444444444";
const PRODUCTO_ID = "22222222-2222-2222-2222-222222222222";
const APP_SECRET = "whatsapp-order-test-secret";
const producto = {
  id: PRODUCTO_ID,
  nombre: "Remera",
  precio: 1200,
  tiene_variantes: false,
};

function buildApp() {
  const modalidadesEntrega = ["ENVIO", "RETIRO"];
  const pedidos = [];
  const mensajes = [];
  const eventos = new Map();
  let nextEventId = 0;

  const pedidoService = new PedidoService({
    pedidoDao: {
      async createConItems(cabecera, items) {
        const pedido = {
          ...cabecera,
          id: `pedido-${pedidos.length + 1}`,
          items,
        };
        pedidos.push(pedido);
        return pedido;
      },
    },
    productoService: {
      async getById(_emprendimientoId, id) {
        assert.equal(id, PRODUCTO_ID);
        return producto;
      },
    },
    varianteService: {
      async getById() {
        throw new Error("No se esperaba resolver una variante");
      },
    },
    clienteService: {
      async getById(_emprendimientoId, id) {
        return { id };
      },
    },
  });

  const eventoCanalService = new EventoCanalService({
    canalService: {
      async resolverPorEvento() {
        return {
          id: CANAL_ID,
          tipo: CHANNEL_TYPE.WHATSAPP,
          emprendimiento_id: EMPRENDIMIENTO_ID,
          identificador_externo: "phone-number-id",
          whatsapp_conexion_id: "conexion-1",
          modalidades_entrega: modalidadesEntrega,
        };
      },
    },
    eventoCanalDao: {
      async findByExternalId(_canalId, externalId) {
        return eventos.get(externalId) ?? null;
      },
      async create({ mensajeriaMessageId }) {
        const evento = { id: `evento-${++nextEventId}`, pedido_id: null };
        eventos.set(mensajeriaMessageId, evento);
        return evento;
      },
      async actualizarEstado(id, estado, pedidoId) {
        const evento = [...eventos.values()].find((item) => item.id === id);
        Object.assign(evento, {
          estado_procesamiento: estado,
          pedido_id: pedidoId ?? null,
        });
        return evento;
      },
    },
    pedidoService,
    productoService: {
      async resolveFromChannel(_emprendimientoId, { nombre }) {
        if (nombre?.toLowerCase() === producto.nombre.toLowerCase()) {
          return {
            estado: "resuelto",
            producto,
            candidatos: [producto],
          };
        }
        return { estado: "faltante", candidatos: [] };
      },
    },
    varianteService: {
      async resolveFromChannel() {
        return { estado: "no_aplica", variante: null };
      },
    },
    clienteService: {
      async findOrCreateFromChannel() {
        return { id: "cliente-1" };
      },
    },
    intentDetector: { detect: () => false },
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
  });

  const controller = new WebhookController({
    webhookService: new WebhookService({
      adapterFactory: new ChannelAdapterFactory(),
      eventoCanalService,
    }),
  });

  const app = express();
  app.use(
    express.json({
      verify: (req, res, buffer) => {
        req.rawBody = buffer;
      },
    }),
  );
  app.post(
    "/webhooks/whatsapp",
    validateWhatsAppSignature,
    controller.receive(CHANNEL_TYPE.WHATSAPP),
  );
  app.use(errorMiddleware);

  return { app, pedidos, mensajes, modalidadesEntrega };
}

let server;
let baseUrl;
let context;
const previousAppSecret = integrations.whatsapp.appSecret;

before(async () => {
  integrations.whatsapp.appSecret = APP_SECRET;
  context = buildApp();
  await new Promise((resolve) => {
    server = context.app.listen(0, resolve);
  });
  baseUrl = `http://127.0.0.1:${server.address().port}`;
});

after(async () => {
  if (server) {
    await new Promise((resolve, reject) => {
      server.close((error) => (error ? reject(error) : resolve()));
    });
  }
  integrations.whatsapp.appSecret = previousAppSecret;
});

let messageNumber = 0;

async function postOrder(text) {
  const body = {
    entry: [
      {
        changes: [
          {
            value: {
              metadata: { phone_number_id: "phone-number-id" },
              contacts: [{ profile: { name: "Ana" } }],
              messages: [
                {
                  id: `wamid.test-${++messageNumber}`,
                  from: "5491112345678",
                  text: { body: text },
                },
              ],
            },
          },
        ],
      },
    ],
  };
  const rawBody = JSON.stringify(body);
  const signature = createHmac("sha256", APP_SECRET)
    .update(rawBody)
    .digest("hex");
  const response = await fetch(`${baseUrl}/webhooks/whatsapp`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "x-hub-signature-256": `sha256=${signature}`,
    },
    body: rawBody,
  });

  return { status: response.status, data: await response.json() };
}

test("persiste Envío y dirección recibidos por WhatsApp", async () => {
  const { status, data } = await postOrder(
    "PEDIDO\nProducto: Remera\nCantidad: 2\nEntrega: Envío\nDirección: Av. Siempre Viva 123\nNombre: Ana",
  );

  assert.equal(status, 200);
  assert.equal(data.pedidoId, "pedido-1");
  assert.equal(context.pedidos[0].modalidad_entrega, "ENVIO");
  assert.equal(
    context.pedidos[0].direccion_entrega,
    "Av. Siempre Viva 123",
  );
});

test("persiste Retiro y dirección cuando vienen en el mensaje", async () => {
  const { status, data } = await postOrder(
    "PEDIDO\nProducto: Remera\nCantidad: 1\nModalidad: Retiro\nDireccion: Calle 2 456\nNombre: Ana",
  );

  assert.equal(status, 200);
  assert.equal(data.pedidoId, "pedido-2");
  assert.equal(context.pedidos[1].modalidad_entrega, "RETIRO");
  assert.equal(context.pedidos[1].direccion_entrega, "Calle 2 456");
});

test("responde 200 y muestra modalidades disponibles sin crear pedido si no está habilitada", async () => {
  context.modalidadesEntrega.splice(0, 2, "ENVIO");
  const { status } = await postOrder(
    "PEDIDO\nProducto: Remera\nCantidad: 1\nEntrega: Retiro\nNombre: Ana",
  );

  const respuesta = context.mensajes.at(-1).texto;
  assert.equal(status, 200);
  assert.match(respuesta, /El local no ofrece Retiro/);
  assert.match(respuesta, /Modalidad habilitada: Envío/);
  assert.match(respuesta, /Entrega: Envío\nDirección:/);
  assert.equal(context.pedidos.length, 2);
});

test("responde 200 con errores detallados y ejemplo si faltan datos", async () => {
  context.modalidadesEntrega.splice(0, 1, "RETIRO");
  const { status } = await postOrder(
    "PEDIDO\nItems:\n- Producto: | Cantidad: 0\nEntrega: Envío\nDirección:\nNombre:",
  );

  const respuesta = context.mensajes.at(-1).texto;
  assert.equal(status, 200);
  assert.match(respuesta, /falta el nombre del producto/i);
  assert.match(respuesta, /cantidad inválida/i);
  assert.match(respuesta, /Dirección/);
  assert.match(respuesta, /Nombre/);
  assert.match(respuesta, /Corregí los datos indicados/);
  assert.match(respuesta, /PEDIDO\nItems:/);
  assert.equal(context.pedidos.length, 2);
});
