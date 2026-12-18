
import { en } from "@/messages/en";
import {
  BarChartIcon,
  BarbellIcon,
  BarbellWatermarkSvg,
  CalendarCheckIcon,
  UsersIcon,
} from "./AuthIcons";

const FEATURE_ICONS = {
  members: UsersIcon,
  attendance: CalendarCheckIcon,
  reports: BarChartIcon,
} as const;

export function BrandPanel() {
  return (
    <section
      aria-label={en.auth.brand.productName}
      className="gms-navy-panel relative flex min-h-[420px] flex-col justify-between overflow-hidden px-6 py-7 text-white sm:px-10 sm:py-9 lg:h-full lg:min-h-0 lg:px-10 lg:py-8 xl:px-14 xl:py-10"
    >
      <div
        aria-hidden="true"
        className="gms-dot-matrix pointer-events-none absolute inset-0 opacity-75"
      />

      <BarbellWatermarkSvg className="pointer-events-none absolute -right-10 -bottom-6 hidden h-44 w-80 text-blue-300/10 lg:block" />

      <div className="relative z-10 flex items-center gap-3">
        <span className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#1d63ed] text-white shadow-md shadow-blue-950/40">
          <BarbellIcon className="h-5 w-5" />
        </span>

        <span className="text-xl font-bold tracking-tight text-white">
          {en.auth.brand.shortName}
        </span>
      </div>

      <div className="relative z-10 my-6 max-w-md lg:my-0">
        <h1 className="text-2xl font-bold tracking-tight text-white sm:text-3xl lg:text-3xl xl:text-4xl">
          {en.auth.brand.productName}
        </h1>

        <p className="mt-2 text-sm leading-relaxed text-slate-300 sm:text-base">
          {en.auth.brand.tagline}
        </p>

        <ul className="mt-5 space-y-3 lg:mt-6 lg:space-y-3">
          {en.auth.brand.features.map((feature) => {
            const Icon = FEATURE_ICONS[feature.id];

            return (
              <li
                key={feature.id}
                className="flex items-start gap-3 rounded-xl border border-blue-400/15 bg-blue-500/10 px-3.5 py-2.5 backdrop-blur-xs sm:gap-3.5 sm:px-4 sm:py-3"
              >
                <span className="mt-0.5 inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-blue-400/25 bg-[#1d63ed]/20 text-blue-300">
                  <Icon className="h-4.5 w-4.5" />
                </span>

                <div>
                  <h2 className="text-sm font-semibold text-white">
                    {feature.title}
                  </h2>

                  <p className="mt-0.5 text-xs leading-relaxed text-slate-300 sm:text-sm">
                    {feature.description}
                  </p>
                </div>
              </li>
            );
          })}
        </ul>
      </div>

      <div aria-hidden="true" className="relative z-10 hidden lg:block" />
    </section>
  );
}
