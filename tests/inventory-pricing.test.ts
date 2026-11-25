import { test } from "node:test";
import assert from "node:assert/strict";
import { priceFromUSD, usdFromARS, sanitizePricing, validateReprice } from "../src/lib/inventory-pricing";
import { sanitizeInventoryInput } from "../src/lib/inventory";

test("USD conserva base y recalcula pesos sin aumentos acumulativos", () => {
  assert.equal(priceFromUSD(50, 1450, 1), 72500);
  assert.equal(priceFromUSD(50.25, 1450, 1000), 73000);
  assert.equal(priceFromUSD(50, 1600, 1), 80000);
  assert.equal(priceFromUSD(usdFromARS(75000, 1450), 1450, 1), 75000);
});

test("USD valida cotización, redondeo y límites antes de persistir", () => {
  for (const value of [0, -1, NaN, Infinity, "1450", null]) {
    assert.throws(() => priceFromUSD(50, value as number, 1));
    assert.throws(() => priceFromUSD(value as number, 1450, 1));
  }
  assert.throws(() => priceFromUSD(50, 1450, 3));
  assert.throws(() => priceFromUSD(1000000, 1000000, 1));
  assert.throws(() => usdFromARS(0, 1450));
  assert.deepEqual(sanitizePricing({ nombre: "A" }), {});
  assert.throws(() => sanitizePricing({ precioVentaFxARS: 1500 }));
  assert.equal(sanitizePricing({ precioVentaUSD: null }).precioVentaFxARS, null);
  assert.throws(() => sanitizePricing({ precioVentaUSD: 50 }));
  assert.throws(() => sanitizePricing({ precioVentaUSD: 50, precioVentaFxARS: 1500, precioVentaFxFuente: "oficial" }));
  assert.equal(sanitizePricing({ precioVentaUSD: 50, precioVentaFxARS: 1500, precioVentaFxFuente: "manual" }).precioVentaRedondeo, 1);
  assert.throws(() => priceFromUSD(0.000001, 0.01, 1000));
  const input = sanitizeInventoryInput({ precioVentaUSD: 50, precioVentaFxARS: 1500, precioVentaFxFuente: "blue", precioVentaRedondeo: 1, precioVentaARS: 3 });
  assert.equal(input.precioVentaUSD, 50);
  assert.equal(input.precioVentaARS, 75000, "el servidor calcula los pesos, no confía en el cliente");
});

test("actualización USD requiere selección única y revisión de cada producto", () => {
  const row = { id: "12345678-1234-1234-1234-123456789abc", revision: "123" };
  const body = { rows: [row], fx: 1500, fuente: "manual", redondeo: 100 };
  assert.deepEqual(validateReprice(body).rows, [row]);
  assert.throws(() => validateReprice(null as unknown as Record<string, unknown>));
  assert.throws(() => validateReprice([] as unknown as Record<string, unknown>));
  for (const patch of [{ rows: [] }, { rows: [row, row] }, { rows: [{ ...row, revision: "" }] }, { rows: [{ ...row, id: "bad" }] }, { fx: 0 }, { fuente: "oficial" }, { redondeo: 5 }]) {
    assert.throws(() => validateReprice({ ...body, ...patch }));
  }
});
