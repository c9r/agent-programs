import { test } from "node:test";
import assert from "node:assert/strict";
import { capitalize } from "../src/index.ts";

void test("capitalize", () => {
  assert.equal(capitalize("pkg"), "Pkg");
  assert.equal(capitalize(""), "");
});
