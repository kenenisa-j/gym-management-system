import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import DevComponentsPage from "@/app/dev/components/page";
import { ComponentsShowcase } from "@/components/dev/ComponentsShowcase";
import { en } from "@/messages/en";

const { mockNotFound } = vi.hoisted(() => ({
  mockNotFound: vi.fn(() => {
    throw new Error("NEXT_NOT_FOUND");
  }),
}));

vi.mock("next/navigation", () => ({
  notFound: mockNotFound,
}));

describe("/dev/components showcase", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    mockNotFound.mockClear();
  });

  it("blocks access via notFound() in production", () => {
    vi.stubEnv("NODE_ENV", "production");

    expect(() => DevComponentsPage()).toThrow("NEXT_NOT_FOUND");
    expect(mockNotFound).toHaveBeenCalledTimes(1);
  });

  it("renders the showcase in non-production with all 10 shared components", () => {
    vi.stubEnv("NODE_ENV", "development");

    const element = DevComponentsPage();
    const html = renderToStaticMarkup(element).replaceAll("&amp;", "&");

    expect(mockNotFound).not.toHaveBeenCalled();
    expect(html).toContain(en.ui.showcase.badge);
    expect(html).toContain(en.ui.showcase.title);
    expect(html).toContain(en.ui.showcase.demoDataNotice);
    expect(html).toContain(en.ui.showcase.sections.headerAndPermissions);
    expect(html).toContain(en.ui.showcase.sections.formattingAndStatuses);
    expect(html).toContain(en.ui.showcase.sections.states);
    expect(html).toContain(en.ui.showcase.sections.confirmDialog);
    expect(html).toContain(en.ui.showcase.sections.dataTable);
    expect(html).toContain(en.ui.showcase.sections.fileUpload);
    expect(html).toContain("1,500.00 ETB");
    expect(html).toContain("Demo Member One");
  });

  it("renders interactive Controls inside ComponentsShowcase", () => {
    const html = renderToStaticMarkup(<ComponentsShowcase />);
    expect(html).toContain(en.ui.showcase.controls.openStandardDialog);
    expect(html).toContain(en.ui.showcase.controls.openReasonDialog);
    expect(html).toContain(en.ui.fileUpload.chooseFile);
  });
});
