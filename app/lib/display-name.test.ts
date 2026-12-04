import { describe, expect, it } from "vitest";

import { displayName, initials } from "./display-name";

describe("displayName", () => {
  it("turns an all-caps name into title case, keeping connectors low", () => {
    expect(displayName("DOCENTE DE PRUEBA")).toBe("Docente de Prueba");
    expect(displayName("ANA MARÍA DEL CAMPO Y LÓPEZ")).toBe("Ana María del Campo y López");
  });

  it("reads subject names the same way, keeping roman numerals in capitals", () => {
    expect(displayName("INTRODUCCION A LA PROGRAMACION")).toBe("Introduccion a la Programacion");
    expect(displayName("CALCULO EN VARIAS VARIABLES II")).toBe("Calculo en Varias Variables II");
    expect(displayName("FISICA IV")).toBe("Fisica IV");
  });

  it("leaves a name that already has lowercase letters alone", () => {
    expect(displayName("Ana de la Cruz")).toBe("Ana de la Cruz");
    expect(displayName("ana@example.edu")).toBe("ana@example.edu");
  });
});

describe("initials", () => {
  it("takes the first name and the first surname when there are four or more words", () => {
    expect(initials("DOCENTE PRUEBA EJEMPLO GÓMEZ")).toBe("DE");
    expect(initials("Ana María del Campo López")).toBe("AC");
  });

  it("takes the first two words otherwise, or one letter", () => {
    expect(initials("Bruno Prueba")).toBe("BP");
    expect(initials("bruno")).toBe("B");
    expect(initials("ana@example.edu")).toBe("A");
  });
});
