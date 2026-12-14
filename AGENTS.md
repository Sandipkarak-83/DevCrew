# DevCrew UI and Engineering Guidelines

## Design and color

- Treat the color palette in `app/globals.css` as the single source of truth. Define new theme colors as CSS custom properties there; do not introduce one-off color literals in component styles.
- Keep the product's palette recognizable: sunshine `#F5C63C`, coral `#F47F6B`, rose `#BB5098`, mauve `#7A5197`, and indigo `#5344A9`.
- Use indigo for primary actions and focus, neutral ink for text, quiet surfaces for cards, and coral/rose as restrained accents. Preserve readable contrast and visible keyboard focus.
- Use the existing `--font-sans` / `--font-heading` tokens and a clear hierarchy: compact uppercase eyebrow labels, prominent tightly tracked page headings, readable body copy, and small muted helper text.
- Prefer spacious layouts, restrained borders, rounded cards, and responsive behavior. At narrow widths, stack content and keep actions comfortably tappable.
- Use semantic HTML, accessible labels, keyboard-operable controls, visible loading states, and clear inline error feedback.

## Coding conventions

- Use TypeScript with strict types; avoid `any`, silent catches, and success-shaped error fallbacks.
- Keep server-only authentication, database access, and provider tokens on the server. Never return OAuth access tokens to the browser.
- Authorize every data read/write against the authenticated user. Validate user input at the server boundary, even when the UI also validates it.
- Keep components and route handlers small and follow the existing Next.js App Router and Drizzle patterns.
- Use existing dependencies and icons from `lucide-react`; do not add packages for functionality already available in the project.
- Persist schema changes in `db/schema.ts` and validate them with the existing Drizzle scripts.
- Use CSS custom properties in `app/globals.css` for theme colors, typography, and shared design tokens.
- Use `npm run dev`, `npm run build`, and `npm start` so the Next.js launcher prepares the local, non-synced cache and dependency paths. Development uses Webpack to avoid Windows/Turbopack manifest rename failures in this OneDrive-hosted workspace.

## Project structure

- `app/`: Next.js App Router pages and API route handlers.
- `components/auth/`: authentication UI controls.
- `components/workspaces/`: workspace creation and selection UI.
- `db/`: Drizzle database client and PostgreSQL schema.
- `lib/`: shared authentication clients/configuration and utilities.
- `app/globals.css`: global theme variables, typography, and shared application styles.

## Verification

- Run `npx tsc --noEmit` after TypeScript changes.
- Run `npm run build` for application changes that affect routes, authentication, or styling.
- Run `npm run db:generate` when the Drizzle schema changes and include generated migrations where applicable.

<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

<!-- BEGIN:nextjs-agent-upgrade -->

## Next.js upgrade reminders

Upgrade reminders emitted by this project's installed Next.js CLI during `next dev` or `next build` are part of the `experimental.agentUpgrade` workflow. Follow these reminders' instructions while respecting user instructions declining upgrades.

<!-- END:nextjs-agent-upgrade -->
