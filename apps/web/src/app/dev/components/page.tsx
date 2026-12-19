import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { ComponentsShowcase } from "@/components/dev/ComponentsShowcase";
import { en } from "@/messages/en";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: `${en.ui.showcase.title} | ${en.app.shortName}`,
  robots: { index: false, follow: false },
};

export default function DevComponentsPage() {
  if (process.env.NODE_ENV === "production") {
    notFound();
  }

  return <ComponentsShowcase />;
}
