import { describe, expect, it } from "vitest";
import { hostedPageFromPath, hostedPagePaths } from "./hosted";

describe("hosted public routes", () => {
  it("recognizes permanent policy paths", () => {
    expect(hostedPageFromPath(hostedPagePaths.about)).toBe("about");
    expect(hostedPageFromPath(hostedPagePaths.terms)).toBe("terms");
    expect(hostedPageFromPath(hostedPagePaths.privacy)).toBe("privacy");
    expect(hostedPageFromPath("/quietbrightotter")).toBeUndefined();
  });
});
