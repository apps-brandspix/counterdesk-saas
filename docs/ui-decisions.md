# UI Decisions Log

## Stack Lock (F-35)
- **Node / pnpm:** Node `22` (`.nvmrc`, `engines.node >=22.0.0`, CI `node-version: 22`), `pnpm@9.15.9` (`packageManager`, `engines.pnpm: 9.15.9`, `.npmrc` `save-exact=true`).
- **Next.js & React:** `next@16.5.1`, `@next/eslint-plugin-next@16.5.1`, `react@19.3.1`, `react-dom@19.3.1`, `@types/react@19.3.3`, `@types/react-dom@19.3.0` — matches `ui_work_plan.md` §7 stack lock.
- **Tailwind CSS:** `tailwindcss@4.3.5`, `@tailwindcss/postcss@4.3.5` — CSS-first `@import 'tailwindcss'` + `@theme` in `globals.css`; removed `tailwind.config.ts`.
- **Root dev tooling (exact):** `@axe-core/playwright@4.10.2`, `@playwright/test@1.50.1`, `eslint@9.16.0`, `@eslint/js@9.16.0`, `eslint-config-prettier@9.1.0`, `prettier@3.4.2`, `typescript@5.7.2`, `typescript-eslint@8.18.1`, `vitest@2.1.8`.
- **App dependencies (exact):** `lucide-react@0.468.0`, `@tanstack/react-table@8.20.6`, `@testing-library/react@16.1.0`, `@testing-library/jest-dom@6.6.3`, `jsdom@25.0.1`, `postcss@8.4.49`, `@types/node@22.10.2`.

## Plan-Listed Libraries (F-22, F-36)
- `@counterdesk/ui` (`packages/ui`): Shared accessible UI primitives for `apps/tenant` and `apps/master`.
- `@radix-ui/react-dialog@1.3.4`: Accessible modal/sheet focus trap, scroll lock, and `aria-labelledby` (F-26).
- `@tanstack/react-query@5.108.7`: Server state caching, deduplication, and background refetching (F-36).
- `@tanstack/react-virtual@3.14.34`: List virtualisation for large datasets (F-36).
- `react-hook-form@7.93.0`, `zod@4.6.7`, `@hookform/resolvers@7.0.15`: Schema-validated forms (F-36).
- `i18next@27.2.12`, `react-i18next@18.0.3`: Locale resource files and ICU-compatible plurals (F-30, F-36).
- `recharts@3.11.3`: Overview and Reports charts (F-14, F-23, F-36).
