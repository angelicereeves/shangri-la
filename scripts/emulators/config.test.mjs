import { spawnSync } from "node:child_process";
import { describe, expect, it } from "vitest";

const config = new URL("./config.mjs", import.meta.url);
const runtime = new URL("./runtime.mjs", import.meta.url);

function load(overrides = {}, verifyRuntime = false) {
  const env = Object.fromEntries(
    Object.entries(process.env).filter(([name]) => !name.startsWith("SHANGRI_LA_EMULATOR_")),
  );
  const script = verifyRuntime
    ? "await (await import(" + JSON.stringify(runtime.href) + ")).assertFirebaseCliAvailable()"
    : "await import(" + JSON.stringify(config.href) + ")";
  return spawnSync(process.execPath, ["--input-type=module", "-e", script], {
    encoding: "utf8", env: { ...env, ...overrides },
  });
}

describe("emulator environment configuration", () => {
  it("accepts the default project and ports", () => {
    expect(load({}, true).status).toBe(0);
  });

  it("rejects a CLI config that disagrees with the expected runtime ports", () => {
    const result = load({ SHANGRI_LA_EMULATOR_AUTH_PORT: "19199" }, true);
    expect(result.status).not.toBe(0);
    expect(result.stderr).toMatch(/auth emulator configuration must use 127.0.0.1:19199/);
  });

  it.each([
    [{ SHANGRI_LA_EMULATOR_PROJECT_ID: "production" }, /demo Firebase project/],
    [{ SHANGRI_LA_EMULATOR_PROJECT_ID: "demo-" }, /demo Firebase project/],
    [{ SHANGRI_LA_EMULATOR_AUTH_PORT: "0x238b" }, /Invalid emulator port/],
    [{ SHANGRI_LA_EMULATOR_UI_PORT: "8085" }, /ports must be different/],
    [{ SHANGRI_LA_EMULATOR_CONFIG: "../outside.json" }, /inside this worktree/],
  ])("rejects unsafe settings %j", (overrides, reason) => {
    const result = load(overrides);
    expect(result.status).not.toBe(0);
    expect(result.stderr).toMatch(reason);
  });
});
