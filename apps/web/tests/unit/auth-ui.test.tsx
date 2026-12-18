import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { BrandPanel } from "@/components/auth/BrandPanel";
import { RoleAccessGrid } from "@/components/auth/RoleAccessGrid";
import { SignInForm } from "@/components/auth/SignInForm";
import { en } from "@/messages/en";

vi.mock("next/navigation", () => ({
  useRouter: () => ({
    replace: vi.fn(),
    refresh: vi.fn(),
  }),
}));

describe("sign-in UI rendering", () => {
  it("renders the brand panel with headline, tagline, and three feature items", () => {
    const html = renderToStaticMarkup(<BrandPanel />).replaceAll("&amp;", "&");

    expect(html).toContain(en.auth.brand.shortName);
    expect(html).toContain(en.auth.brand.productName);
    expect(html).toContain(en.auth.brand.tagline);
    for (const feature of en.auth.brand.features) {
      expect(html).toContain(feature.title);
      expect(html).toContain(feature.description);
    }
  });

  it("renders all sign-in form fields, controls, role tiles, and footer", () => {
    const html = renderToStaticMarkup(<SignInForm />);

    expect(html).toContain(en.auth.signIn.title);
    expect(html).toContain(en.auth.signIn.subtitle);
    expect(html).toContain(en.auth.signIn.identifierLabel);
    expect(html).toContain(en.auth.signIn.identifierPlaceholder);
    expect(html).toContain(en.auth.signIn.passwordLabel);
    expect(html).toContain(en.auth.signIn.passwordPlaceholder);
    expect(html).toContain(en.auth.signIn.rememberMe);
    expect(html).toContain(en.auth.signIn.forgotPassword);
    expect(html).toContain(en.auth.signIn.submitButton);
    expect(html).toContain(en.auth.signIn.roleAccessHeading);
    expect(html).toContain(en.app.copyright);
    for (const role of en.auth.signIn.roles) {
      expect(html).toContain(role.label);
    }
  });

  it("renders the five role tiles as non-authoritative buttons", () => {
    const html = renderToStaticMarkup(<RoleAccessGrid />);
    for (const role of en.auth.signIn.roles) {
      expect(html).toContain(role.label);
    }
    expect(html.match(/<button /g)?.length).toBe(5);
  });
});
