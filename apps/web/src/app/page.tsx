import { en } from "@/messages/en";

export default function HomePage() {
  return (
    <main className="flex min-h-screen flex-col items-center justify-center px-6 py-16">
      <div className="w-full max-w-lg rounded-2xl border border-slate-200 bg-white p-8 text-center shadow-sm">
        <span className="inline-flex items-center rounded-full bg-slate-100 px-3 py-1 text-xs font-medium text-slate-700">
          {en.home.badge}
        </span>
        <h1 className="mt-4 text-3xl font-semibold tracking-tight text-slate-900">
          {en.home.title}
        </h1>
        <p className="mt-3 text-sm text-slate-600">{en.home.subtitle}</p>
      </div>
    </main>
  );
}
