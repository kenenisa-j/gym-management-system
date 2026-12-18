
import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { BrandPanel } from "@/components/auth/BrandPanel";
import { SignInForm } from "@/components/auth/SignInForm";
import { getSession } from "@/lib/auth/session";
import { en } from "@/messages/en";

export const metadata: Metadata = {
  title: `${en.auth.signIn.submitButton} | ${en.app.name}`,
  description: en.auth.signIn.subtitle,
};

export default async function LoginPage() {
  const session = await getSession();

  if (session) {
    redirect("/");
  }

  return (
    <main className="grid min-h-dvh grid-cols-1 lg:h-dvh lg:min-h-0 lg:grid-cols-2">
      <BrandPanel />
      <SignInForm />
    </main>
  );
}
