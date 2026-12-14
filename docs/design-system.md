# Counter Desk Design System

A cohesive, high-craft visual language synthesizing three tactile reference directions across the Counter Desk multi-tenant SaaS (`apps/tenant`) and Platform Governance console (`apps/master`).

---

## 1. Visual Direction & Theme Mapping

| Reference | Visual Signature | Where Used |
|---|---|---|
| **Ref 1 — Cream + Peach + Charcoal** | Warm cream canvas (`#F6F1E9`), peach/orange segmented pill-blob arc gauge, floating charcoal dock navigation (`#1D1F1E`) with orange rounded-square active state, soft list cards with round thumbnails and bold right-aligned numbers, frosted glass callout chips with leader lines. | **Dashboards & Data Screens** (`Owner`, `Manager`, `Today`, `Bookings`, `Cards`, `Customers`, `Billing`, `Reports`, `Team`) |
| **Ref 2 — Forest Green + Mint + Orange** | Deep forest-green stage (`#06301D` / `#0B4D2E`), soft mint cards (`#B7E8C0`), hero subject illustrations overlapping card edges, vibrant orange pill CTA with white circular arrow button inside, round white glass icon buttons, `98K+` oversized stat with `AvatarStack`, `4.8 ★` rating badge, white tile cards with corner `+` buttons. | **Landing, Login, Onboarding, Empty States, Hero Accent Cards** (`/login`, `/signin`, `/setup`, employee quick-action tiles, empty illustrations) |
| **Ref 3 — Burgundy + Cream + Blush** | Expressive display typography with italic serif accent words, tilted label tag (`Welcome To`), tilted perspective mosaic of app screens, ✦ sparkle ornaments, pill nav bar, burgundy (`#8B1A2E`) + blush (`#F3D9D6`) + cream (`#F6F1E9`). | **Editorial Brand Moments** (Landing tilted mosaic + label tags + sparkle dividers) & **Platform Governance Console** (`apps/master` exclusively) |

> **Strict Separation Rule:** Shop Owner & Employee areas (`apps/tenant`) use the **Forest Green / Mint / Cream / Peach / Charcoal** system. The **Burgundy + Blush** palette is reserved strictly for Platform Governance (`apps/master`) and editorial accents.

---

## 2. Color Tokens (`packages/ui-tokens/src/tokens.css`)

### Core Palette
- **Forest Green:** `--cd-forest: #0B4D2E`, `--cd-forest-deep: #06301D`
- **Mint:** `--cd-mint: #B7E8C0`, `--cd-mint-soft: #EFFAF1`
- **Warm Cream:** `--cd-cream: #F6F1E9`, `--cd-cream-elevated: #FFFDF9`
- **Peach & Orange CTA:** `--cd-peach: #FF9A6B`, `--cd-orange: #FF6A2B`, `--cd-orange-cta: #D44507` (AA-compliant 4.5:1+ with white text), `--cd-orange-text: #B83B08` (AA-compliant on cream/white)
- **Charcoal:** `--cd-charcoal: #1D1F1E`
- **Platform Governance (Burgundy + Blush):** `--cd-burgundy: #8B1A2E`, `--cd-burgundy-deep: #5C0E1D`, `--cd-blush: #F3D9D6`

### Semantic Aliases
- Light mode (`:root`): `--cd-bg: #F6F1E9`, `--cd-surface: #FFFDF9`, `--cd-surface-muted: #EDE6DA`, `--cd-surface-tinted: #E4F4E7`, `--cd-surface-sage: #B7E8C0`, `--cd-accent: #0B4D2E`, `--cd-highlight: #FF9A6B`, `--cd-cta: #D44507`, `--cd-focus-ring: #FF6A2B`.
- Dark mode (`[data-theme='dark']`): `--cd-bg: #0D1511`, `--cd-surface: #15211B`, `--cd-surface-muted: #1D2B24`, `--cd-surface-sage: #183E2B`, `--cd-text: #F2EFE9`.
- Master Governance (`[data-brand='master']`): overrides `--cd-bg: #F6F1E9`, `--cd-accent: #8B1A2E`, `--cd-brand-deep: #5C0E1D`, `--cd-surface-tinted: #F3D9D6`, `--cd-rail-bg: #2A0B12` (deep burgundy-charcoal dock), with dark mode support under `[data-brand='master'][data-theme='dark']`.

---

## 3. Typography

- **Display (`--cd-font-display`):** `Bricolage Grotesque` (weights 600, 700, 800), tight tracking (`-0.03em`), oversized hero scale (`clamp(2.25rem, 4.5vw, 4.25rem)`).
- **Editorial Serif Accent (`--cd-font-serif`):** `Instrument Serif` (italic, weight 400) used for 1–2 emphasis words per major heading (e.g. *Effortless* Counter Desk).
- **Body (`--cd-font-sans`):** `Plus Jakarta Sans` (weights 400, 500, 600, 700) for crisp legibility and warm geometric proportions.
- **Numeric / Codes (`--cd-font-mono`):** `JetBrains Mono` (`tabular-nums`) for card numbers (`RC-1001`), money, counters, and OTP/TOTP codes.

---

## 4. Radii & Shadows

- **Radii:** No sharp corners anywhere (`--cd-radius-sm: 18px`, `--cd-radius-md: 24px`, `--cd-radius-lg: 32px`, `--cd-radius-xl: 40px`, `--cd-radius-pill: 9999px`).
- **Shadows (soft, warm-tinted, never harsh gray):**
  - `--cd-shadow-card: 0 12px 32px -14px rgba(29, 31, 30, 0.10), 0 2px 8px -2px rgba(11, 77, 46, 0.05)`
  - `--cd-shadow-float: 0 24px 54px -16px rgba(6, 48, 29, 0.28)`
  - `--cd-shadow-orange: 0 14px 28px -10px rgba(255, 106, 43, 0.45)`
  - `--cd-shadow-burgundy: 0 22px 48px -16px rgba(92, 14, 29, 0.28)`

---

## 5. Core Components (`@counterdesk/ui`)

1. **`PillButton`** (and `Button`): Full-pill CTA; `orange` / `primary` renders vibrant orange pill with optional white circular arrow badge (`ArrowRight`) inside on the right. Minimum 48px height, orange keyboard focus ring.
2. **`GlassChip`**: Translucent floating pill badge with backdrop blur and optional leader-line pointer dot for hero visuals.
3. **`StatTile`**: Rounded `28px`–`32px` metric tile with `AnimatedNumber` count-up, uppercase eyebrow, display value, and orange/forest sub-label.
4. **`SegmentedArcGauge`** (and `RadialSegmentedGauge`): Semi-circular gauge composed of chunky rounded pill blobs (`rx=9`), sequentially animated in on mount (`--cd-seg-delay`), center bolt badge, large count-up value, and orange sub-caption.
5. **`OverlapHeroCard`**: Deep forest/mint/burgundy container designed for layered hero illustrations that peek/overlap across the card boundary (`overflow-visible`).
6. **`DockNav`**: Floating `#1D1F1E` charcoal dock (bottom floating bar on `< 768px`, floating left rail on `>= 768px`). Active nav item sits inside a vibrant `#FF6A2B` rounded square (`16px` radius).
7. **`AvatarStack`**: Overlapping circular avatars with crisp ring borders and optional `+` counter badge (Ref 2 `98K+` pattern).
8. **`RatingBadge`**: Oversized score + star badge (`4.8 ★` + caption).
9. **`TiltedLabelTag`**: Skewed/rotated (`-2deg`) ribbon tag (`Welcome To`, `14-Day Trial`, `Platform Governance`) borrowed from Ref 3.
10. **`SparkleDivider`**: Horizontal hairline divider centered around four-point ✦ sparkle ornaments.
11. **`ListCard`**: Ref 1 soft list card (`28px` radius) with circular thumbnail/avatar on left, title + meta, bold right-aligned metric + orange percentage/status sub-text, and bottom mini-stat row + edit/action pill.
12. **`TileCard`**: Ref 2 crisp white rounded tile (`28px` radius) with a circular `+` / arrow button anchored in the top-right corner.

---

## 6. Motion Guidelines

- **Sequential Gauge Reveal:** Gauge segments fade and pop in sequentially (`38ms` stagger per pill).
- **Number Count-Up:** Key KPIs animate smoothly from `0` to target over `550ms` ease-out.
- **Hover Lift & Micro-Tilt:** Interactive cards lift (`-3px`) and micro-tilt (`0.4deg`) on pointer hover.
- **Staggered Fade-Up:** Page sections enter with `cd-fade-up` staggered via `--cd-stagger`.
- **Reduced Motion:** `@media (prefers-reduced-motion: reduce)` disables all transforms, transitions, and keyframe animations immediately.
