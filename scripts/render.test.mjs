/* global URL */

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";

/** The build command render.yaml hands Render, its folded lines joined back up. */
function buildCommand() {
  const lines = readFileSync(
    new URL("../render.yaml", import.meta.url),
    "utf8",
  ).split("\n");
  const marker = lines.findIndex((line) => line.includes("buildCommand:"));
  assert.notEqual(marker, -1, "render.yaml has a buildCommand");
  const indent = lines[marker].length - lines[marker].trimStart().length;
  const command = [];
  for (const line of lines.slice(marker + 1)) {
    const leading = line.length - line.trimStart().length;
    if (!line.trim() || leading <= indent) {
      break;
    }
    command.push(line.trim());
  }
  return command.join(" ");
}

describe("the build command render.yaml gives Render", () => {
  it("carries the two public settings across as VITE_ values", () => {
    const command = buildCommand();

    // Mapped, in that order, directly in front of the build itself.
    assert.match(
      command,
      /VITE_SUPABASE_URL=\$SUPABASE_URL VITE_SUPABASE_PUBLISHABLE_KEY=\$SUPABASE_PUBLISHABLE_KEY node /,
    );
  });

  it("never lets the database reach the build", () => {
    const command = buildCommand();

    assert.equal(command.includes("DATABASE_URL"), false);
  });

  it("never lets the Copilot's key reach the build", () => {
    const command = buildCommand();

    // No VITE_ mapping, no key: only the two public settings cross over.
    assert.equal(command.includes("OPENROUTER"), false);
    assert.equal(command.includes("VITE_OPENROUTER"), false);
  });
});

describe("the Copilot's key in render.yaml", () => {
  it("is declared sync: false, so the running app gets it and the build does not", () => {
    const lines = readFileSync(
      new URL("../render.yaml", import.meta.url),
      "utf8",
    ).split("\n");
    const marker = lines.findIndex(
      (line) => line.trim() === "- key: OPENROUTER_API_KEY",
    );

    assert.notEqual(marker, -1, "render.yaml declares OPENROUTER_API_KEY");
    assert.match(lines[marker + 1], /sync: false/);
  });
});
