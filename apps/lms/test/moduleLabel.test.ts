import { describe, expect, it } from "vitest";
import { moduleHeading, moduleName } from "@/lib/moduleLabel";

describe("moduleName", () => {
  it("turns short-course ids into Module n", () => {
    expect(moduleName("M01")).toBe("Module 1");
    expect(moduleName("M10")).toBe("Module 10");
    expect(moduleHeading("M02", "How AI works")).toBe("Module 2: How AI works");
  });
  it("leaves QCTO module codes alone", () => {
    expect(moduleName("900219-000-00-KM-02")).toBe("900219-000-00-KM-02");
    expect(moduleName("DEMO-KM-01")).toBe("DEMO-KM-01");
    expect(moduleName("M01-L01")).toBe("M01-L01");
  });
});
