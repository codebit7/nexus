# Design system reference

The live styling source is `app/globals.css`, with Tailwind color mapping in `tailwind.config.ts`. Prefer the existing semantic classes and CSS custom properties used by nearby components; this page is a navigation guide, not a complete duplicate token listing.

## Current conventions

- Dark theme is the CSS default; `.light` overrides theme values. `next-themes` controls the theme class.
- Core custom properties include `--bg-*`, `--text-*`, `--border-*`, `--hover-*`, `--accent*`, `--status-*`, `--priority-*`, `--tint-*`, and `--shadow-*`.
- Shadcn-compatible HSL variables (`--background`, `--foreground`, `--primary`, and related values) support shared components and Tailwind mappings.
- Geist is loaded from the `geist` package in the root layout. Icons use `lucide-react`; shared primitives are in `components/ui/`.
- `tailwind.config.ts` extends colors from the CSS variables. Check it before adding a new color utility.

## Change guidance

Reuse existing tokens and components before adding styles. Check both themes, responsive states, focus behavior, and reduced-motion handling in `app/globals.css`. Component classes and inline utility usage are the implementation; not every design decision has a standalone token.

See [AGENTS.md](../AGENTS.md) for UI-only redesign constraints.
