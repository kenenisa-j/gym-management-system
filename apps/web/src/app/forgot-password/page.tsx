import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { ForgotPasswordForm } from "@/components/auth/ForgotPasswordForm";
import { getSession } from "@/lib/auth/session";
import { en } from "@/messages/en";

export const metadata: Metadata = {
  title: `${en.auth.forgotPassword.title} | ${en.app.name}`,
  description: en.auth.forgotPassword.subtitle,
};

export default async function ForgotPasswordPage() {
  const session = await getSession();
  if (session) {
    redirect("/");
  }

  return <ForgotPasswordForm />;
}
