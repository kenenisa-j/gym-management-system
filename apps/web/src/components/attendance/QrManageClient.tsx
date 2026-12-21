"use client";

import Link from "next/link";
import QRCode from "qrcode";
import { useEffect, useRef, useState } from "react";
import {
    ConfirmDialog,
    ErrorState,
    PageHeader,
    StatusBadge,
} from "@/components/ui";
import { useApiQuery } from "@/hooks/useApiQuery";
import { ApiClientError } from "@/lib/api/errors";
import { proxyFetch } from "@/lib/api/proxy-client";
import type { ActiveQrResponse, RotateQrResponse } from "@/lib/attendance/types";
import { en } from "@/messages/en";

export function QrManageClient() {
    const copy = en.attendance.qr;
    const canvasRef = useRef<HTMLCanvasElement | null>(null);
    const [banner, setBanner] = useState<{
        tone: "positive" | "danger";
        text: string;
    } | null>(null);
    const [rotateOpen, setRotateOpen] = useState(false);
    const [rotating, setRotating] = useState(false);
    const [downloading, setDownloading] = useState(false);
    const [renderFailedFor, setRenderFailedFor] = useState<string | null>(null);

    const qrQuery = useApiQuery<ActiveQrResponse>({ path: "qr" });
    const qrUrl = qrQuery.data?.qr_url ?? null;
    const qrRenderFailed = qrUrl !== null && renderFailedFor === qrUrl;

    useEffect(() => {
        const canvas = canvasRef.current;
        if (!qrUrl || !canvas) return;

        let cancelled = false;
        void QRCode.toCanvas(canvas, qrUrl, {
            width: 512,
            margin: 4,
            errorCorrectionLevel: "M",
            color: {
                dark: "#0f172a",
                light: "#ffffff",
            },
        })
            .then(() => {
                if (!cancelled) {
                    canvas.removeAttribute("style");
                    setRenderFailedFor((prev) => (prev === qrUrl ? null : prev));
                }
            })
            .catch(() => {
                if (!cancelled) {
                    setRenderFailedFor(qrUrl);
                }
            });

        return () => {
            cancelled = true;
        };
    }, [qrUrl]);

    async function handleCopy() {
        if (!qrUrl) return;
        try {
            await navigator.clipboard.writeText(qrUrl);
            setBanner({ tone: "positive", text: copy.copiedSuccess });
        } catch {
            setBanner({ tone: "danger", text: en.auth.errors.UNKNOWN_ERROR });
        }
    }

    async function handleDownloadPng() {
        if (!qrUrl || downloading) return;
        setDownloading(true);
        try {
            const dataUrl = await QRCode.toDataURL(qrUrl, {
                width: 1024,
                margin: 4,
                errorCorrectionLevel: "M",
                color: {
                    dark: "#0f172a",
                    light: "#ffffff",
                },
            });
            const link = document.createElement("a");
            link.href = dataUrl;
            link.download = `gms-gym-qr-${qrQuery.data?.created_at.slice(0, 10) ?? "active"}.png`;
            document.body.appendChild(link);
            link.click();
            link.remove();
        } catch {
            setBanner({ tone: "danger", text: copy.qrRenderError });
        } finally {
            setDownloading(false);
        }
    }

    async function handleRotate() {
        if (rotating) return;
        setRotating(true);
        try {
            await proxyFetch<RotateQrResponse>({
                path: "attendance/qr-token/rotate",
                method: "POST",
            });
            setRotateOpen(false);
            setBanner({ tone: "positive", text: copy.rotateSuccess });
            await qrQuery.refetch();
        } catch (caught) {
            setRotateOpen(false);
            setBanner({
                tone: "danger",
                text:
                    caught instanceof ApiClientError
                        ? caught.message
                        : en.auth.errors.UNKNOWN_ERROR,
            });
        } finally {
            setRotating(false);
        }
    }

    return (
        <div className="space-y-6">
            <div className="print:hidden">
                <PageHeader
                    title={copy.title}
                    subtitle={copy.subtitle}
                    breadcrumbs={[
                        { label: en.attendance.breadcrumbHome, href: "/" },
                        { label: en.attendance.title, href: "/attendance" },
                        { label: copy.title },
                    ]}
                    actions={
                        <>
                            <Link
                                href="/attendance"
                                className="inline-flex min-h-[40px] items-center rounded-xl border border-[var(--gms-border)] px-4 text-sm font-medium"
                            >
                                {copy.backToAttendance}
                            </Link>
                            <button
                                type="button"
                                onClick={() => window.print()}
                                disabled={!qrQuery.data}
                                className="inline-flex min-h-[40px] items-center rounded-xl border border-[var(--gms-border)] px-4 text-sm font-medium disabled:opacity-50"
                            >
                                {copy.printButton}
                            </button>
                            <button
                                type="button"
                                onClick={() => setRotateOpen(true)}
                                className="inline-flex min-h-[40px] items-center rounded-xl bg-[var(--gms-status-danger)] px-4 text-sm font-semibold text-white hover:opacity-90"
                            >
                                {copy.rotateButton}
                            </button>
                        </>
                    }
                />
            </div>

            {banner ? (
                <div
                    role={banner.tone === "danger" ? "alert" : "status"}
                    className={`print:hidden flex items-center justify-between gap-3 rounded-xl border p-3.5 text-sm ${banner.tone === "positive"
                        ? "border-[var(--gms-status-positive)]/30 bg-[var(--gms-status-positive-bg)] text-[var(--gms-status-positive-text)]"
                        : "border-[var(--gms-status-danger)]/30 bg-[var(--gms-status-danger-bg)] text-[var(--gms-status-danger-text)]"
                        }`}
                >
                    <span>{banner.text}</span>
                    <button
                        type="button"
                        onClick={() => setBanner(null)}
                        className="shrink-0 text-xs font-semibold underline"
                    >
                        {en.ui.common.clear}
                    </button>
                </div>
            ) : null}

            {qrQuery.isLoading ? (
                <div className="h-56 animate-pulse rounded-2xl bg-[var(--gms-bg-surface-hover)]" />
            ) : qrQuery.errorMessage ? (
                <section className="space-y-3 rounded-2xl border border-[var(--gms-border)] bg-[var(--gms-bg-surface)] p-4 sm:p-6">
                    {qrQuery.error?.status === 404 || qrQuery.error?.status === 409 ? (
                        <div className="flex flex-col items-start gap-3">
                            <h2 className="text-lg font-semibold">
                                {copy.rotationRequiredTitle}
                            </h2>
                            <p className="text-sm text-[var(--gms-text-secondary)]">
                                {copy.rotationRequiredDescription}
                            </p>
                            <button
                                type="button"
                                onClick={() => setRotateOpen(true)}
                                className="inline-flex min-h-[42px] items-center rounded-xl bg-[var(--gms-brand-primary)] px-4 text-sm font-semibold text-white hover:bg-[var(--gms-brand-primary-hover)]"
                            >
                                {copy.rotateButton}
                            </button>
                        </div>
                    ) : (
                        <ErrorState
                            message={qrQuery.errorMessage}
                            onRetry={() => {
                                void qrQuery.refetch();
                            }}
                            compact
                        />
                    )}
                </section>
            ) : qrQuery.data ? (
                <section className="mx-auto w-full max-w-2xl space-y-5 rounded-2xl border border-[var(--gms-border)] bg-[var(--gms-bg-surface)] p-4 text-center sm:space-y-6 sm:p-8 print:border-0 print:bg-white print:p-0 print:text-slate-900 print:shadow-none">
                    <div className="flex flex-wrap items-center justify-center gap-2 print:hidden">
                        <StatusBadge status="active" label={copy.activeBadge} />
                        <span className="text-xs tabular-nums text-[var(--gms-text-secondary)]">
                            {copy.createdLabel}: {qrQuery.data.created_at.slice(0, 10)}
                        </span>
                    </div>

                    <div className="space-y-2">
                        <h2 className="text-2xl font-bold tracking-tight sm:text-3xl">
                            {copy.posterHeading}
                        </h2>
                        <p className="text-sm text-[var(--gms-text-secondary)] sm:text-base print:text-slate-600">
                            {copy.posterHint}
                        </p>
                    </div>

                    <div className="flex flex-col items-center gap-4">
                        {qrRenderFailed ? (
                            <p className="w-full rounded-xl border border-[var(--gms-status-danger)]/30 bg-[var(--gms-status-danger-bg)] px-4 py-3 text-sm text-[var(--gms-status-danger-text)]">
                                {copy.qrRenderError}
                            </p>
                        ) : (
                            <div className="mx-auto inline-flex items-center justify-center rounded-2xl border border-[var(--gms-border)] bg-white p-3 shadow-sm sm:p-4 print:border-2 print:border-slate-900 print:shadow-none">
                                <canvas
                                    ref={canvasRef}
                                    aria-label={copy.posterHeading}
                                    className="block h-52 w-52 sm:h-72 sm:w-72 print:h-96 print:w-96"
                                />
                            </div>
                        )}

                        <div className="w-full rounded-xl border border-dashed border-[var(--gms-border-strong)] bg-[var(--gms-bg-surface-muted)] p-3 sm:p-4 print:border-slate-300 print:bg-slate-50">
                            <p className="text-xs font-semibold uppercase text-[var(--gms-text-secondary)] print:text-slate-500">
                                {copy.urlLabel}
                            </p>
                            <p className="mt-1.5 break-all font-mono text-xs font-medium text-[var(--gms-text-primary)] print:text-slate-900">
                                {qrQuery.data.qr_url}
                            </p>
                        </div>
                    </div>

                    <div className="flex flex-col justify-center gap-2.5 sm:flex-row sm:gap-3 print:hidden">
                        <button
                            type="button"
                            onClick={() => {
                                void handleDownloadPng();
                            }}
                            disabled={downloading || qrRenderFailed}
                            className="min-h-[40px] w-full rounded-xl bg-[var(--gms-brand-primary)] px-4 text-sm font-semibold text-white hover:bg-[var(--gms-brand-primary-hover)] disabled:opacity-50 sm:w-auto"
                        >
                            {copy.downloadButton}
                        </button>
                        <button
                            type="button"
                            onClick={() => {
                                void handleCopy();
                            }}
                            className="min-h-[40px] w-full rounded-xl border border-[var(--gms-border)] px-4 text-sm font-medium hover:bg-[var(--gms-bg-surface-hover)] sm:w-auto"
                        >
                            {copy.copyButton}
                        </button>
                    </div>
                </section>
            ) : null}

            <ConfirmDialog
                open={rotateOpen}
                title={copy.rotateTitle}
                description={copy.rotateDescription}
                variant="destructive"
                isLoading={rotating}
                onConfirm={() => handleRotate()}
                onCancel={() => setRotateOpen(false)}
            />
        </div>
    );
}