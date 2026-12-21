import { expect, test } from "vitest";
import { weatherFor } from "./weather.ts";

test("the same city always gets the same weather", () => {
  const { city: _a, ...pune } = weatherFor("Pune");
  const { city: _b, ...lower } = weatherFor("pune");
  expect(pune).toEqual(lower);
  expect(weatherFor("Delhi")).toMatchObject({ city: "Delhi" });
});

test("weather looks plausible", () => {
  for (const city of ["Delhi", "Mumbai", "Pune", "Chennai", "x"]) {
    const w = weatherFor(city);
    expect(w.tempC).toBeGreaterThanOrEqual(5);
    expect(w.tempC).toBeLessThanOrEqual(40);
    expect(["sunny", "cloudy", "rain", "haze", "windy"]).toContain(w.condition);
  }
});
