import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import { useApiMutation, useApiQuery } from "@/hooks";
import { ApiClientError } from "@/lib/api/errors";
import {
  buildProxyUrl,
  proxyFetch,
  shouldAttachIdempotencyKey,
} from "@/lib/api/proxy-client";
import { en } from "@/messages/en";

describe("proxyFetch and Idempotency-Key rules", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("builds /api/proxy URLs and filters empty query parameters", () => {
    expect(
      buildProxyUrl("/members", {
        page: 1,
        limit: 20,
        search: "",
        status: undefined,
      }),
    ).toBe("/api/proxy/members?page=1&limit=20");

    expect(buildProxyUrl("/api/v1/finance/summary", { from: "2026-12-01" })).toBe(
      "/api/proxy/finance/summary?from=2026-12-01",
    );
  });

  it("requires Idempotency-Key only on member creation and financial mutations", () => {
    expect(shouldAttachIdempotencyKey("GET", "/members")).toBe(false);
    expect(shouldAttachIdempotencyKey("GET", "/payments")).toBe(false);
    expect(shouldAttachIdempotencyKey("POST", "/members")).toBe(true);
    expect(shouldAttachIdempotencyKey("PATCH", "/members/1")).toBe(false);
    expect(shouldAttachIdempotencyKey("POST", "/payments")).toBe(true);
    expect(shouldAttachIdempotencyKey("POST", "/payments/10/verify")).toBe(true);
    expect(shouldAttachIdempotencyKey("POST", "/refunds")).toBe(true);
    expect(shouldAttachIdempotencyKey("POST", "/expenses")).toBe(true);
    expect(shouldAttachIdempotencyKey("PATCH", "/expenses/4")).toBe(true);
    expect(shouldAttachIdempotencyKey("POST", "/attendance/manual-checkin")).toBe(
      false,
    );
  });

  it("never attaches Idempotency-Key or raw tokens on read queries", async () => {
    const fetchSpy = vi.fn<typeof fetch>().mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          success: true,
          data: { items: [], pagination: { page: 1, limit: 20, total: 0, totalPages: 1 } },
        }),
        { status: 200, headers: { "content-type": "application/json" } },
      ),
    );
    vi.stubGlobal("fetch", fetchSpy);

    const res = await proxyFetch<{ items: unknown[] }>({
      path: "/members",
      method: "GET",
      query: { page: 1 },
    });

    expect(res.status).toBe(200);
    expect(res.data.items).toEqual([]);
    const [url, init] = fetchSpy.mock.calls[0];
    expect(url).toBe("/api/proxy/members?page=1");
    const headers = new Headers(init?.headers);
    expect(headers.has("Idempotency-Key")).toBe(false);
    expect(headers.has("Authorization")).toBe(false);
  });

  it("attaches Idempotency-Key on financial mutations and maps fieldErrors", async () => {
    const fetchSpy = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            success: true,
            message: "Payment recorded",
            data: { payment: { id: "99" } },
          }),
          { status: 201, headers: { "content-type": "application/json" } },
        ),
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            success: false,
            message: "Validation failed",
            error: {
              code: "VALIDATION_ERROR",
              details: [{ field: "phone", message: "Phone is already in use" }],
            },
          }),
          { status: 400, headers: { "content-type": "application/json" } },
        ),
      );
    vi.stubGlobal("fetch", fetchSpy);

    const paymentResult = await proxyFetch<{ payment: { id: string } }>({
      path: "/payments",
      method: "POST",
      body: { amount: "1500.00", method: "cash", paymentType: "membership" },
    });
    expect(paymentResult.data.payment.id).toBe("99");

    const firstHeaders = new Headers(fetchSpy.mock.calls[0][1]?.headers);
    expect(firstHeaders.get("Idempotency-Key")).toBeTruthy();

    try {
      await proxyFetch({
        path: "/members",
        method: "POST",
        body: { fullName: "Test Member", phone: "+251911223344" },
      });
      expect.unreachable("Expected ApiClientError");
    } catch (error) {
      expect(error).toBeInstanceOf(ApiClientError);
      const apiError = error as ApiClientError;
      expect(apiError.status).toBe(400);
      expect(apiError.code).toBe("VALIDATION_ERROR");
      expect(apiError.message).toBe(en.auth.errors.VALIDATION_ERROR);
      expect(apiError.fieldErrors).toEqual({
        phone: "Phone is already in use",
      });
    }
  });
});

describe("useApiQuery and useApiMutation hooks", () => {
  it("renders disabled query and initial mutation states safely", () => {
    function Probe() {
      const query = useApiQuery<{ ok: boolean }>({
        path: "/members",
        enabled: false,
      });
      const mutation = useApiMutation<{ id: string }, { fullName: string }>({
        path: "/members",
        method: "POST",
      });

      return (
        <div>
          <span>loading:{String(query.isLoading)}</span>
          <span>pending:{String(mutation.isPending)}</span>
          <span>error:{String(mutation.isError)}</span>
        </div>
      );
    }

    const html = renderToStaticMarkup(<Probe />);
    expect(html).toContain("loading:false");
    expect(html).toContain("pending:false");
    expect(html).toContain("error:false");
  });
});
