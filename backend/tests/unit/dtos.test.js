import { test, describe } from "node:test";
import assert from "node:assert/strict";

import {
  createPedidoChannelSchema,
  createPedidoManualSchema,
} from "../../src/modules/pedidos/dtos/create-pedido-manual.dto.js";
import { updatePedidoDetailsSchema } from "../../src/modules/pedidos/dtos/update-pedido-details.dto.js";
import {
  changeOrderStatusSchema,
  listPedidosQuerySchema,
} from "../../src/modules/pedidos/dtos/change-order-status.dto.js";
import { pedidoResponseSchema } from "../../src/modules/pedidos/dtos/order-response.dto.js";
import { createProductoSchema } from "../../src/modules/productos/dtos/create-producto.dto.js";
import { createCanalSchema } from "../../src/modules/canales/dtos/create-canal.dto.js";
import {
  createClienteSchema,
  updateClienteSchema,
} from "../../src/modules/clientes/dtos/create-cliente.dto.js";
import { loginSchema } from "../../src/modules/auth/dtos/login.dto.js";

const UUID = "22222222-2222-2222-2222-222222222222";

describe("DTO de pedido manual", () => {
  test("aplica defaults y coerciona numeros", () => {
    const dto = createPedidoManualSchema.parse({
      items: [{ producto_id: UUID, cantidad: "3" }],
    });

    assert.equal(dto.items[0].cantidad, 3);
    assert.equal(dto.estado_cobro, "PENDIENTE");
    assert.equal(dto.reservar_stock, false);
  });

  test("los pedidos de canal tampoco reservan stock al crearse", () => {
    const dto = createPedidoChannelSchema.parse({
      canal_id: UUID,
      items: [{ producto_id: UUID, cantidad: 1 }],
    });

    assert.equal(dto.reservar_stock, false);
  });

  test("rechaza cantidad cero o negativa", () => {
    assert.throws(
      () => createPedidoManualSchema.parse({ items: [{ producto_id: UUID, cantidad: 0 }] }),
      /entero mayor a 0/
    );
  });

  test("rechaza un pedido sin items", () => {
    assert.throws(() => createPedidoManualSchema.parse({ items: [] }), /al menos un item/);
  });

  test("rechaza un productoId que no es UUID", () => {
    assert.throws(
      () => createPedidoManualSchema.parse({ items: [{ producto_id: "abc", cantidad: 1 }] }),
      /UUID/
    );
  });

  test("acepta y valida los datos de entrega y pago", () => {
    const dto = createPedidoManualSchema.parse({
      modalidad_entrega: "ENVIO",
      direccion_entrega: "Av. Siempre Viva 123",
      fecha_prevista_entrega: "2026-11-25",
      hora_prevista_entrega: "18:30:00",
      medios_pago: ["Transferencia"],
      items: [{ producto_id: UUID, cantidad: 1 }],
    });

    assert.equal(dto.direccion_entrega, "Av. Siempre Viva 123");
    assert.equal(dto.hora_prevista_entrega, "18:30:00");
    assert.deepEqual(dto.medios_pago, ["Transferencia"]);
  });
});

describe("DTO de respuesta de pedido", () => {
  test("conserva la condición comercial del cliente asociado", () => {
    const response = pedidoResponseSchema.parse({
      id: UUID,
      emprendimiento_id: UUID,
      cliente_id: UUID,
      origen_tipo: "MANUAL",
      canal_id: null,
      estado: "RECIBIDO",
      estado_cobro: "PENDIENTE",
      modalidad_entrega: null,
      fecha_prevista_entrega: null,
      subtotal: 0,
      total: 0,
      observaciones: null,
      requiere_revision: false,
      created_at: "2026-11-27T00:00:00.000Z",
      updated_at: "2026-11-27T00:00:00.000Z",
      cliente: {
        id: UUID,
        nombre: "Ana",
        condicion_comercial: "DEUDOR",
      },
    });

    assert.equal(response.cliente.condicion_comercial, "DEUDOR");
  });
});

describe("DTO de edición de entrega y pago", () => {
  test("permite limpiar campos opcionales y modificar los medios de pago", () => {
    const dto = updatePedidoDetailsSchema.parse({
      cliente_id: UUID,
      direccion_entrega: null,
      hora_prevista_entrega: null,
      medios_pago: ["Mercado Pago"],
    });

    assert.equal(dto.cliente_id, UUID);
    assert.equal(dto.direccion_entrega, null);
    assert.equal(dto.hora_prevista_entrega, null);
    assert.deepEqual(dto.medios_pago, ["Mercado Pago"]);
  });

  test("permite desasignar el cliente", () => {
    assert.equal(
      updatePedidoDetailsSchema.parse({ cliente_id: null }).cliente_id,
      null,
    );
  });

  test("rechaza un cuerpo vacío", () => {
    assert.throws(() => updatePedidoDetailsSchema.parse({}), /al menos un dato/);
  });
});

describe("DTO de estado de pedido", () => {
  test("acepta los estados del dominio", () => {
    assert.equal(changeOrderStatusSchema.parse({ estado: "LISTO" }).estado, "LISTO");
  });

  test("rechaza un estado inexistente", () => {
    assert.throws(
      () => changeOrderStatusSchema.parse({ estado: "VOLANDO" }),
      (error) =>
        error.issues?.some(
          (issue) =>
            issue.code === "invalid_enum_value" && issue.path[0] === "estado",
        ) ?? false,
    );
  });
});

describe("DTO de filtros de listado de pedidos", () => {
  test("normaliza estados, pago, cliente, rango de fecha y paginación", () => {
    const filtros = listPedidosQuerySchema.parse({
      estado: ["RECIBIDO", "LISTO"],
      estado_pago: "pagado",
      desde: "2026-11-24",
      hasta: "2026-11-25",
      cliente_id: UUID,
      cliente: " Ana ",
      limite: "51",
      offset: "50",
    });

    assert.deepEqual(filtros.estado, ["RECIBIDO", "LISTO"]);
    assert.equal(filtros.estado_cobro, "PAGADO");
    assert.equal(filtros.desde, "2026-11-24");
    assert.equal(filtros.hasta, "2026-11-25");
    assert.equal(filtros.cliente_id, UUID);
    assert.equal(filtros.cliente, "Ana");
    assert.equal(filtros.limite, 51);
    assert.equal(filtros.offset, 50);
  });

  test("acepta el filtro exacto por fecha prevista y estado de cobro", () => {
    const filtros = listPedidosQuerySchema.parse({
      fecha_prevista_entrega: "2026-11-24",
      estado_cobro: "PENDIENTE",
    });

    assert.equal(filtros.fecha_prevista_entrega, "2026-11-24");
    assert.equal(filtros.estado_cobro, "PENDIENTE");
  });
});

describe("DTO de producto", () => {
  test("exige precio mayor a cero", () => {
    assert.throws(
      () => createProductoSchema.parse({ nombre: "X", precio: 0 }),
      (error) =>
        error.issues?.some(
          (issue) => issue.code === "too_small" && issue.path[0] === "precio",
        ) ?? false,
    );
  });

  test("acepta precio como string", () => {
    const dto = createProductoSchema.parse({ nombre: "X", precio: "1500.50" });
    assert.equal(dto.precio, 1500.5);
    assert.equal(dto.stock_minimo, 0);
  });

  test("impone maximo de longitud del nombre", () => {
    assert.throws(
      () => createProductoSchema.parse({ nombre: "a".repeat(200), precio: 10 }),
      /at most 150/
    );
  });
});

describe("DTO de cliente", () => {
  test("acepta las condiciones definidas por el enum de la base de datos", () => {
    for (const condicion of ["OK", "DEUDOR", "IRRESPETUOSO", "CANCELADOR"]) {
      assert.equal(
        createClienteSchema.parse({ nombre: "Ana", condicion }).condicion,
        condicion
      );
      assert.equal(updateClienteSchema.parse({ condicion }).condicion, condicion);
    }
  });

  test("normaliza condiciones en minúsculas al valor uppercase de la base", () => {
    assert.equal(
      createClienteSchema.parse({ nombre: "Ana", condicion: "deudor" }).condicion,
      "DEUDOR"
    );
    assert.equal(
      updateClienteSchema.parse({ condicion: "irrespetuoso" }).condicion,
      "IRRESPETUOSO"
    );
  });

  test("rechaza condiciones que no existen en el enum de la base de datos", () => {
    assert.throws(
      () => createClienteSchema.parse({ nombre: "Ana", condicion: "BLOQUEADO" })
    );
    assert.throws(() => updateClienteSchema.parse({ condicion: "BLOQUEADO" }));
  });

  test("acepta campos opcionales vacíos al crear y editar", () => {
    const camposVacios = {
      apellido: "",
      telefono: "",
      direccion: "",
      observaciones: "",
      tipo_documento: "",
      numero_documento: "",
      email: "",
      foto_url: "",
    };

    for (const schema of [createClienteSchema, updateClienteSchema]) {
      const resultado = schema.parse({ nombre: "Ana", ...camposVacios });
      for (const campo of Object.keys(camposVacios)) {
        assert.equal(resultado[campo], undefined);
      }
    }
  });

  test("sigue rechazando valores opcionales no vacíos inválidos", () => {
    assert.throws(
      () => createClienteSchema.parse({ nombre: "Ana", email: "no-es-email" })
    );
    assert.throws(() => updateClienteSchema.parse({ telefono: "123" }));
  });
});

describe("DTO de canal", () => {
  test("rechaza un tipo de canal no soportado", () => {
    assert.throws(
      () => createCanalSchema.parse({ tipo: "MANUAL", identificador_externo: "x" }),
      /inválido/
    );
  });

  test("exige identificadorExterno", () => {
    assert.throws(
      () => createCanalSchema.parse({ tipo: "TELEGRAM" }),
      /Required/
    );
  });
});

describe("DTO de login", () => {
  test("rechaza emails invalidos", () => {
    assert.throws(() => loginSchema.parse({ email: "no-es-mail", password: "x" }), /email/);
  });
});
