import { describe, expect, it } from "vitest";
import { DEFAULT_WIDGET_ORDER, sanitizeWidgetOrder } from "@/lib/dashboard-widgets";

describe("sanitizeWidgetOrder", () => {
  it("sans préférence : ordre par défaut, avec le widget Activités récurrentes", () => {
    expect(sanitizeWidgetOrder(undefined)).toEqual(DEFAULT_WIDGET_ORDER);
    expect(DEFAULT_WIDGET_ORDER).toContain("ACTIVITIES");
  });

  it("ignore les clés inconnues", () => {
    expect(sanitizeWidgetOrder(["WORKLOAD", "OBSOLETE"], new Date("2027-01-01"))).toEqual(["WORKLOAD"]);
  });

  it("ajoute en fin de liste un widget apparu après l'enregistrement de la préférence", () => {
    expect(sanitizeWidgetOrder(["HR_INDICATORS", "WORKLOAD"], new Date("2026-10-01"))).toEqual([
      "HR_INDICATORS",
      "WORKLOAD",
      "ACTIVITIES",
    ]);
  });

  it("respecte un widget retiré dans une préférence enregistrée depuis son ajout", () => {
    expect(sanitizeWidgetOrder(["HR_INDICATORS", "WORKLOAD"], new Date("2026-12-20"))).toEqual(["HR_INDICATORS", "WORKLOAD"]);
  });

  it("ne le duplique pas s'il est déjà choisi", () => {
    expect(sanitizeWidgetOrder(["ACTIVITIES", "WORKLOAD"], new Date("2026-10-01"))).toEqual(["ACTIVITIES", "WORKLOAD"]);
  });
});
