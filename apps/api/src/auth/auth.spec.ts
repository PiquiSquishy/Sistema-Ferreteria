import { describe, expect, it } from "vitest";
import { hashPassword, LoginThrottle, passwordMatches } from "./auth.js";

describe("contraseñas", () => {
  it("verifica el hash y rechaza contraseñas cortas", () => {
    const hash = hashPassword("una-clave-larga-123");
    expect(passwordMatches("una-clave-larga-123", hash)).toBe(true);
    expect(passwordMatches("otra-clave-larga-123", hash)).toBe(false);
    expect(() => hashPassword("corta")).toThrow();
  });
});

describe("LoginThrottle (RNF-10)", () => {
  it("bloquea después de 5 intentos fallidos y libera al terminar la ventana", () => {
    let now = 0;
    const throttle = new LoginThrottle(5, 1000, () => now);
    for (let i = 0; i < 5; i++) { throttle.assertAllowed("ana|1.1.1.1"); throttle.fail("ana|1.1.1.1"); }
    expect(() => throttle.assertAllowed("ana|1.1.1.1")).toThrow(/Demasiados intentos/);
    expect(() => throttle.assertAllowed("luis|1.1.1.1")).not.toThrow();
    now = 1001;
    expect(() => throttle.assertAllowed("ana|1.1.1.1")).not.toThrow();
  });

  it("un inicio de sesión correcto reinicia el contador", () => {
    const throttle = new LoginThrottle(2, 1000, () => 0);
    throttle.fail("ana|ip"); throttle.succeed("ana|ip"); throttle.fail("ana|ip");
    expect(() => throttle.assertAllowed("ana|ip")).not.toThrow();
  });
});
