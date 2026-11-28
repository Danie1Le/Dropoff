# Dropoff web: design system

The design system for the web app (spec #163): one system for every screen. It is app UI, not a marketing site. Every screen follows this file; a deviation is a review finding.

## Look in one line
White sheet, near-black ink, one blue for action and live state. Geist type. Rounded controls, calm motion. The map and the timeline are the product; chrome stays quiet.

## Tokens (Tailwind theme + CSS variables, one source)
Define as CSS variables on `:root` and map them into the Tailwind theme (`colors.bg`, `colors.surface`, ...). Components use the theme names, never raw hex.

| Token | Light | Dark (`prefers-color-scheme: dark`) | Use |
|---|---|---|---|
| bg | #ffffff | #0a0d14 | page ground |
| surface | #f4f4f4 | #131824 | panels, cards, map frame ground |
| ink | #111111 | #e9edf3 | all reading text, hairlines at 12-15% alpha |
| muted | #6b6b6b | #9aa3b2 | labels, times, meta only (never body text) |
| accent / action | #1a4be0 | #5ab9fc | primary button, links, focus ring, current timeline step, courier marker |
| accent-ink | #ffffff | #0a0d14 | text on accent |
| danger | #b3261e | #ff8a80 | field errors and error banners only |
| line | ink @ 12% | ink @ 14% | 1px borders and row rules |

- Interface 90-95% neutral. Accent is the only colour; under 3% of a screen outside the primary button. Never violet/lavender. No gradients, no shadows on buttons.
- Highlight by contrast, not colour. Status is shown by words + position, never colour alone.

## Type
- Geist for all text and display, Google Fonts, `display=swap`, loaded once. Figures that line up (order ids, money, times) use Geist's tabular figures, not a second font.
- Scale: h1 32/40 weight 500 tracking -0.035em; h2 24/32 500; h3 18/28 500; body 16/24 400; small 14/20; label 13/18 500. Nothing under 13px.
- Sentence case everywhere. No tracked capitals, no small caps. Money in tabular figures (`font-variant-numeric: tabular-nums`), formatted from cents ("$21.98"). A number never breaks from its unit.
- Reading lines at most ~62 characters.

## Spacing, radius, layout
- Spacing steps 4, 8, 12, 16, 24, 32, 48, 64 (Tailwind defaults map: 1, 2, 3, 4, 6, 8, 12, 16). Nothing off-scale.
- Radius ("round", consumer app): controls 10px, panels 16px, cards and the map frame 24px, buttons full pill. One radius per kind of element.
- One content container: max width 1120px, 16px side gutter under 640px, 24px above. Equal left and right edges on every screen.
- Header: product name "Dropoff" as a plain wordmark (Geist 500) left, nav (Merchants, Your orders) and the customer switcher right. One column at 390px, menu collapses to a sheet with `aria-expanded` on its toggle.
- Tracking page: timeline and map side by side at 1024+, stacked (map first, timeline under) below. The map frame keeps a fixed aspect, never collapses to 0 height.

## Components (one of each kind)
- **Buttons:** primary (filled accent, the only filled button in any view, marks the main action: "Place order", "Create customer"), secondary (1px line, ink text). 44px tall, 16px label, 24px side padding, full width on phones. Label is a verb + object. Disabled = 40% opacity plus a reason nearby in text.
- **Links:** accent text, underline on hover (drawn), always visible focus ring.
- **Cards:** surface ground, 1px line, radius 24, 16-24px padding, never a box in a box. A linked card (merchant, order row) lifts 2px on hover.
- **Rows** (menu items, order lines, Your orders): 1px rule between rows, name left, price/total right in tabular figures.
- **Fields:** visible `<label>` above, 48px tall, 16px text, radius 10; error text under the field in danger colour, `aria-invalid` + `aria-describedby`; checked on submit, never while typing; first failed field takes focus.
- **Quantity stepper:** minus / number / plus, each 44px target, `aria-label` on the icon buttons ("Remove one Margherita").
- **Status pill:** label 13px 500 on surface with 1px line; current status uses accent text. Same component in lists and on the tracking page.
- **Timeline:** vertical list; done steps ink with a filled dot, the current step accent with a ring, future steps muted with a hollow dot; each step shows time (tabular figures) and actor in muted. Cancelled ends the line with its reason sentence.
- **Connection indicator:** small pill "Live" (accent dot) / "Reconnecting" (muted dot, text says it); `role="status"`.
- **Banners:** one inline banner style for errors (danger text, 1px danger line, surface ground) placed above the form or section it concerns. No toasts, no modals.
- **Empty and loading states:** skeleton rows in surface colour (no shimmer animation under reduced motion); empty states one sentence + one action.

## Map (Leaflet)
- OSM tiles with visible attribution; tile URL from `VITE_TILE_URL`. Frame radius 24, 1px line.
- Markers drawn as small inline SVG/HTML, not default Leaflet images: merchant = ink rounded square with a fork glyph; delivery address = accent pin; courier = accent dot with a 2px bg ring. Stale courier (no location 15 s): opacity 40% plus a muted "Last seen 20 s ago" label. Pin picker (create customer): demo-area circle drawn as a 1px accent line, no fill.
- Every marker has an accessible name (the map is `role="region"` with a label; the same facts are also in text beside it).

## Motion (quiet, purposeful)
- Durations 150-200ms, ease-out. Buttons: hover darkens/steps, press scales to 0.98. Linked cards lift 2px. Courier marker moves to each new location over ~600ms (linear).
- Nothing fades in on scroll, no parallax, no carousels, no tilt, no loops except the live dot's soft pulse (paused under reduced motion).
- `prefers-reduced-motion: reduce`: all transitions off, marker jumps, nothing stays hidden.

## Copy voice
- Plain, short, specific, in the glossary's words: customer, merchant, menu item, order, order status, courier, delivery address, live tracking. Never user, account, restaurant, driver, cart, dish.
- Headings name the thing ("Merchants", "Your orders", "Order 1042"). Buttons: verb + object ("Place order", "Cancel order", "Create customer", "Switch customer").
- Errors say what happened and what to do, in one sentence, from the Problem Details `code`: "This merchant closed while you were ordering. Pick another merchant." Never show raw codes, stack traces or "Something went wrong".
- Status copy: Placed "Waiting for the merchant", Accepted "Merchant accepted", Preparing "Being prepared", Ready "Ready, finding a courier" (until a courier location arrives, then "Courier on the way to the merchant"), Picked up "On its way to you", Delivered "Delivered", Cancelled by system "Cancelled: the merchant did not accept in time".
- No exclamation marks, no "Oops", no emoji, no filler ("simply", "just", "seamless").

## Finish gate (each UI ticket, checked before the PR opens)
1. Widths 1440, 1024, 768, 390 and 320: no sideways scroll, nothing overlapping, one column at 390, buttons full width on phones.
2. Contrast: body text 7:1 (ink on bg/surface), muted 4.5:1, accent text and controls 4.5:1 / 3:1; checked in light and dark.
3. Keyboard: every control reachable in reading order, visible 2px accent focus ring, skip link to main, no `tabindex` > 0, menu toggle reports state.
4. Every control and field has a visible label or accessible name; headings step h1 > h2 > h3; one h1 per route; `<html lang="en">`, a title per route.
5. Tap targets at least 44px outside running text.
6. Reduced motion respected; nothing animates on scroll.
7. Copy check against the voice section: glossary words only, verb + object buttons, sentence-case, no raw codes.
8. Tokens only (no raw hex or off-scale spacing in components); one button pair, one card, one field style.
Screenshots at 1440 and 390 (light) and 390 (dark) go in the PR description.
