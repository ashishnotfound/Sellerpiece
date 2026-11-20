import { expect, it } from "vitest";
import { formatRoas } from "../src/domain/ppc";

it("renders undefined ROAS as unavailable instead of undefinedx", () => {
  expect(formatRoas(null)).toBe("—");
  expect(formatRoas(0)).toBe("0.00x");
  expect(formatRoas(2.5)).toBe("2.50x");
});
