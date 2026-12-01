import { test } from "node:test";
import assert from "node:assert/strict";
import { AuthController } from "../../src/modules/auth/auth.controller.js";

test("AuthController.me incluye el email del usuario autenticado", async () => {
  const controller = new AuthController({
    authService: {
      async me(token) {
        assert.equal(token, "token-de-prueba");
        return {
          id: "usuario-1",
          email: "prueba.emprendete@gmail.com",
          nombre: "Cuenta demo",
          user_metadata: {},
        };
      },
    },
    emprendimientoService: {},
  });
  const response = {
    statusCode: null,
    body: null,
    status(code) {
      this.statusCode = code;
      return this;
    },
    json(body) {
      this.body = body;
      return this;
    },
  };

  await controller.me({ userToken: "token-de-prueba" }, response);

  assert.equal(response.statusCode, 200);
  assert.equal(response.body.email, "prueba.emprendete@gmail.com");
  assert.equal(response.body.nombre, "Cuenta demo");
});
