# Dropoff web: design system

This is the design system for the web app. Every screen follows it: the tokens, the type scale, the shell, the shared components and the layout written down here for each screen. It is app UI, not a marketing site.

## The idea

Dropoff moves food across Austin from a merchant, through a courier, to a delivery address. The one live moment in the product is watching the courier move, so color is spent on that and nothing else.

- **A familiar layer.** System fonts and system grays carry text, controls and navigation. Buttons, fields, links and the nav keep the sizes, places and behavior people know.
- **One signal color, from the subject.** Hi-vis orange, like a courier's vest, marks only what is moving right now: the courier on the map, the current timeline step's ring, the live dot and the route strip's fill. Actions are ink-filled, links are underlined ink, and status words are a quieter ink.
- **A signature on the tracking page.** The route strip (below) says where the order is in one glance, with the same three glyphs as the map.
- **Every screen leads with its job.** The answer someone came for sits at the top; at regular width the second column holds the screen's live or summary object instead of staying empty.

## Color

Six color tokens and two line tokens, defined once in `web/src/index.css` for light, dark and increased contrast (`prefers-contrast: more`). Components use the theme names (`bg-canvas`, `text-ink-2`, `border-edge` ...); no color value appears anywhere else, and Tailwind's own palette is switched off. Each token keeps its hue in light and dark and changes only lightness, so the product looks like itself in both.

| Token | Role | Light | Dark | Increased contrast (light / dark) |
|---|---|---|---|---|
| canvas | page ground, label on a primary button | #ffffff | #000000 | unchanged |
| raised | grouped rows, summary panel, map frame ground, unavailable buttons | #f2f2f7 | #1c1c1e | unchanged |
| ink | reading text, primary button fill, links, focus ring, merchant and address markers | #1d1d1f | #f5f5f7 | unchanged |
| ink-2 | times, actors, addresses, status words in lists, page counter, unavailable labels | #6a6a6f | #a1a1a6 | #3a3a3c / #c7c7cc |
| signal | graphics only: courier dot, current-step ring, live dot, route-strip fill | #d94f00 | #ff9f43 | #a33a0a / #ffb36b |
| alert | field errors, error banners, Cancel order | #c41e3a | #ff6482 | unchanged |
| edge (line) | control boundaries: fields, secondary buttons, stepper, map controls | #86868b | #7c7c80 | equals ink |
| hairline (line) | decorative rules: rows, the header, the pill | #e5e5ea | #38383a | equals edge, so ink |

Contrast, as WCAG ratios:

| Pair | Light | Dark | Increased contrast (light / dark) | Needs |
|---|---|---|---|---|
| ink on canvas / raised | 16.83 / 15.08 | 19.29 / 15.63 | same | 4.5 |
| canvas label on an ink button | 16.83 | 19.29 | same | 4.5 |
| ink-2 on canvas / raised | 5.38 / 4.82 | 8.16 / 6.61 | 11.35 / 10.17, 12.47 / 10.10 | 4.5 |
| alert on canvas / raised | 5.84 / 5.24 | 7.40 / 5.99 | same | 4.5 |
| signal on canvas / raised | 4.14 / 3.71 | 10.29 / 8.34 | 6.63 / 5.94, 11.91 / 9.65 | 3 (graphics) |
| signal on the muted map | 3.29 (on about #e5e5e5) | 5.57 (on about #3a3a3a) | 5.26 / 6.45 | 3 (graphics) |
| edge on canvas / raised | 3.62 / 3.25 | 5.05 / 4.09 | 16.83 / 19.29 (ink) | 3 (control boundary) |
| hairline on canvas | 1.26 | 1.79 | 16.83 / 19.29 (ink) | decorative, exempt |

Rules:

- **Signal is never text** and never carries meaning alone: the status line and the timeline always say the same thing in words. Orange appears at most four times on a screen.
- **Alert always comes with a sentence** that says what happened and what to do.
- **Nothing is told by color alone.** Links are underlined, timeline dots also differ in shape, Open and Closed are words.
- **Unavailable controls** take the raised fill with an ink-2 label (4.82:1 light, 6.61:1 dark), never reduced opacity, and keep a sentence nearby that says why.
- No gradients, no shadows, no translucency or blur.

## Type

System faces only; nothing is downloaded, so the app follows the reader's font settings and no request leaves the origin for fonts.

- **Body and controls:** `system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI Variable Text", "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif` (`font-sans`, the default).
- **Display:** `ui-rounded, "SF Pro Rounded", system-ui, ...` (`font-display`), the rounded face on Apple platforms and the platform's display face elsewhere. It is used for the tracking status line and nowhere else.
- **Figures:** money, order numbers and times use tabular figures (`tabular-nums`). Money is formatted from cents ("$21.98"), and a number never breaks from its unit.

The scale is in rem, so the browser's text size setting scales it. It mirrors Apple's Large text styles. Each style is a Tailwind size that carries its line height and weight (`text-title-1`, `text-subhead` ...); Tailwind's own sizes are switched off.

| Style | Class | Size / line height (px) | Weight | Used for |
|---|---|---|---|---|
| Display | `text-display font-display` | 34/41, 28/34 below 640 | 700 | the tracking status line only |
| Title 1 | `text-title-1` | 28/34 | 700 | the h1 on list and form screens |
| Title 2 | `text-title-2` | 22/28 | 600 | h2 sections, and the order page's h1 |
| Headline | `text-headline` | 17/22 | 600 | merchant names, menu item names, order numbers, button labels, the total |
| Body | `text-body` | 17/24 below 1024, 16/24 from 1024 | 400 | reading text, field text (the page default) |
| Subhead | `text-subhead text-ink-2` | 15/20 | 400 | addresses, times, actors, list status |
| Footnote | `text-footnote` | 13/18 | 500 | pills, map attribution, page counter. Nothing is smaller |

- Weights are 400, 600 and 700, plus 500 for Footnote; no light or thin weights. No custom letter spacing: the system face adjusts it per size.
- Sentence case everywhere. No tracked capitals, no small caps.
- Reading lines stay at most about 62 characters.

## Layout

Lists are grouped rows on the raised ground, every screen leads with what it is for, and at regular width the second column holds the screen's live or summary object (the order bar, the map).

- **Widths:** compact below 640 px; medium from 640 to 1023 px, which behaves as compact with wider gutters; regular from 1024 px. The tracking page also stacks by its own content width (below).
- **Container:** one, 1120 px wide, with 16 px side gutters below 640 px and 24 px above. Left and right edges are equal on every screen.
- **Spacing steps:** 4, 8, 12, 16, 24, 32, 48, 64 (Tailwind 1, 2, 3, 4, 6, 8, 12, 16). Nothing off the scale.
- **Radius:** controls (buttons, fields, map controls) 10 px (`rounded-control`); panels (grouped lists, banners, the summary column, the map frame, the customer menu) 12 px (`rounded-panel`). Pills, the stepper's buttons and the initials disc are fully round.
- **Large text:** everything is sized in rem. Rows grow taller, and the header and the order bar wrap instead of clipping at 200% text.

## Shell

```
compact 390                                  regular 1440
┌──────────────────────────────────────┐     ┌──────────────────────────────────────────────────────────────┐
│ Dropoff   Merchants  Your orders (SL)│ 56  │ Dropoff               Merchants   Your orders   (SL) Sam Lee ▾│ 64
├──────────────────────────────────────┤     ├──────────────────────────────────────────────────────────────┤
```

- **Header:** one row, 56 px tall below 1024 px and 64 px from 1024 px, with a hairline under it. The wordmark "Dropoff" (Headline, bold) sits left; the nav and the customer button sit right. Below about 360 px, or at large text sizes, the row wraps instead of clipping.
- **Nav:** "Merchants" and "Your orders", in Body ink-2; the page shown is ink and semibold. Each link is a 44 px target.
- **Customer button:** a 32 px initials disc ("SL") on the raised ground. Below 640 px the disc is the whole button, inside a 44 px target; from 640 px the name and a chevron follow it. Its accessible name is always "Customer <name>", and it reports `aria-expanded`. With no customer yet, it is the link "Create customer", shown below 640 px as a 32 px plus disc in a 44 px target.
- **Customer menu:** a full-width panel below 640 px and a 288 px popover from 640 px, on canvas with a hairline edge. It lists the customers made in this browser ("Switch customer"), marks the current one with a check and semibold text, and ends with the link "Create customer". Escape closes it and returns focus to the button.
- **Skip link** to the main region first in the tab order; it shows on focus.

## Components

One of each kind, shared from `web/src/ui/`.

- **Buttons** (`ui/buttons.ts`): 44 px tall, 24 px side padding, Headline label, 10 px radius, full width on phones. The **primary** button is ink-filled with a canvas label and marks the one main action of a view ("Place order", "Create customer"). The **secondary** button has an edge outline and an ink label. On hover the primary fill steps lighter and the secondary takes the raised ground. An **unavailable** button is `aria-disabled` (so it keeps focus), takes the raised fill with an ink-2 label, and ignores hover. Labels are a verb and an object.
- **Pending button** (`ui/PendingButton.tsx`): a button for an action that takes a moment, with a status line beside it while it runs ("Placing order").
- **Links** (`ui/link.ts`): ink, always underlined, the underline thicker on hover. A link never depends on color.
- **Focus:** every control shows a 2 px ink ring with a 2 px offset (16.83:1 light, 19.29:1 dark). It is global, so no component draws its own.
- **Fields:** a visible label above, 48 px tall, Body text, 10 px radius, an edge border. The error sentence sits under the field in alert (`ui/FieldError.tsx`), with `aria-invalid` and `aria-describedby`. Fields are checked on submit, never while typing, and the first failed field takes focus.
- **Quantity stepper** (`ui/QuantityStepper.tsx`): minus, count, plus. The buttons are 44 px circles with an edge outline and an accessible name ("Remove one Margherita"); at a limit they are unavailable (raised fill, ink-2 icon). The count is tabular.
- **Status pill** (`ui/pill.ts`): Footnote on the raised ground with a hairline; the caller picks the text color, which is ink-2 for an order's status. It is never a link and never colored.
- **Grouped rows:** a list on the raised ground with 12 px corners, rows separated by hairlines, the leading text first and trailing details (status, total, chevron) on the right. When the whole row is the link, its ground turns canvas under the pointer (`ui/motion.ts`), so its text only gains contrast.
- **Banners** (`ui/banner.ts`): the one inline error style: alert text and an alert line on the raised ground, above the form or section it concerns, with `role="alert"`. A failed load adds a button to reload it ("Reload merchants", `ui/LoadFailed.tsx`). No toasts, no modals.
- **Loading** (`ui/LoadingRows.tsx`): placeholder rows in the list's own shape, raised blocks between hairlines, with a status line for screen readers ("Loading menu"). They do not pulse under reduced motion.
- **Empty states:** one sentence and one action ("You have no orders yet. Browse merchants").
- **Paging** (`ui/PageLinks.tsx`): "Page 2 of 3" in Footnote ink-2 with Previous page and Next page as secondary buttons, kept in the address (`?page=2`). A list of one page shows no paging at all.

## Map

Leaflet with OpenStreetMap tiles (the tile server comes from `VITE_TILE_URL`), with visible attribution.

- **Muted tiles:** grayscale in light (`grayscale(1) contrast(.92) brightness(1.04)`, land about #e5e5e5) and grayscale inverted in dark (`grayscale(1) invert(1) brightness(.82)`, about #2a2a2a to #3a3a3a). Only the courier carries color.
- **Markers** (`map/markers.ts`), drawn inline rather than from Leaflet's images, each with an accessible name: the merchant is an ink rounded square with a canvas fork; the delivery address is an ink pin with a canvas center; the courier is a signal dot with a 2 px canvas ring. A courier with no location for 15 s fades and gets an ink-2 "Last seen 20 s ago" label.
- **Controls:** 44 px zoom buttons on canvas with an edge border and 10 px radius; at a limit they take the raised fill and an ink-2 icon.
- **Frame:** the map sits in a panel (12 px radius, hairline edge, raised ground while tiles load) with a fixed aspect, so it never collapses. The map is a labelled region, and the same facts are always in text beside it.
- **Pin picker** (Create customer): the demo area is a 1 px dashed ink circle with no fill, and the pin is the ink delivery pin.

## Screens

### Merchants

```
compact                                      regular (two columns of rows)
Merchants                       Title 1      Merchants                                         Title 1
┌──────────────────────────────────┐         ┌───────────────────────────┐ ┌───────────────────────────┐
│ Congress Tacos                 › │ 64      │ Congress Tacos          › │ │ South Lamar BBQ         › │
│ 6670 Riverside Dr · Open         │         │ 6670 Riverside Dr · Open  │ │ 1343 Guadalupe St · Open  │
├──────────────────────────────────┤ hair    ├───────────────────────────┤ ├───────────────────────────┤
│ South Lamar BBQ                › │         │ Barton Springs Burgers  › │ │ East Sixth Noodles      › │
│ 1343 Guadalupe St · Open         │         │ 2730 Burnet Rd · Open     │ │ 6107 Guadalupe St · Open  │
└──────────────────────────────────┘         └───────────────────────────┘ └───────────────────────────┘
                                             Page 2 of 3        [Previous page] [Next page]   (only if more than one page)
```

- Grouped rows on the raised ground: one column below 1024 px, two from 1024 px. Each row is at least 64 px tall and the whole row is the link.
- Each merchant is a list item with its name as a heading, in Headline. Under it, the address and "Open" or "Closed" in Subhead ink-2 are separate pieces of text; the dot between them is hidden from assistive technology.
- A closed merchant's row is ink-2 throughout and still links to its page.
- Loading placeholders take the row shape. Ten merchants fit in about 700 px at 390.

### Merchant page

```
compact                                      regular
Congress Tacos                  Title 1      Congress Tacos                                       Title 1
6670 Riverside Dr · Open        Subhead      6670 Riverside Dr · Open
Menu                            Title 2      Menu                              ┌ Your order ─────────────┐ sticky
┌──────────────────────────────────┐         ┌──────────────────────────────┐  │ 2 × Breakfast taco 17.98│ top 88
│ Breakfast taco   8.99  (−) 2 (+) │         │ Breakfast taco 8.99 (−) 2 (+)│  │ 1 × Brisket plate  15.99│
│ Brisket plate   15.99  (−) 1 (+) │         │ Brisket plate 15.99 (−) 1 (+)│  │ ────────────────────────│
│ …                                │         │ …                            │  │ Total $33.97            │
└──────────────────────────────────┘         └──────────────────────────────┘  │ [      Place order     ]│
┌──────────────────────────────────┐ sticky   (640 px)                         └─────────────────────────┘
│ Total $33.97      [ Place order ]│ bottom                                     (352 px)
└──────────────────────────────────┘ 72 + safe area
```

- The menu is a list of rows: the item name in Headline, the price in tabular figures, and the stepper. Each menu item is a list item.
- **The order bar** is one element, restyled by width and never rendered twice. Below 1024 px it sticks to the bottom of the viewport (canvas ground, hairline above, `padding-bottom: env(safe-area-inset-bottom)`) with the total and Place order side by side, down to 320 px. From 1024 px it becomes a 352 px sticky summary column beside the menu, on the raised ground, listing the chosen lines, the total and Place order.
- Each summary line is one phrase ("2 × Breakfast taco") and is not a list item inside the main region. The total is one piece of text ("Total $33.97").
- With nothing chosen, the bar says "Choose at least one menu item." and Place order is unavailable.
- A closed merchant and an empty menu keep their sentences.

### Create customer

```
compact                                      regular
Create customer                 Title 1      Create customer                                      Title 1
Name      [______________________]           Name     [____________________]   ┌──────────────────────────┐
Address   [______________________]           Address  [____________________]   │                          │
Delivery address on the map                  Delivery address on the map       │    map 4:3, muted,       │
Choose the spot … inside the circle.         Choose the spot … circle.         │    ink pin, ink 1 px     │
┌──────────────────────────────────┐         [Place pin at map centre]         │    dashed demo circle    │
│          map 4:3                 │         Pin at 30.2672, −97.7431  (ink-2) │                          │
└──────────────────────────────────┘         [ Create customer ]               └──────────────────────────┘
[ Place pin at map centre ]                  (form 448 px)                     (map 600 px)
Pin at 30.2672, −97.7431        Subhead
[        Create customer        ]
```

- From 1024 px the form is on the left (448 px) and a 4:3 map on the right (600 px); below that they stack, form first.
- Fields as in Components. The instruction is device-neutral: "Choose the spot on the map where deliveries go, inside the circle."
- The pin's position reads in Subhead ink-2 under the map.

### Your orders

```
compact                                      regular (list capped at 760 px)
Your orders                     Title 1      Your orders                                          Title 1
┌──────────────────────────────────┐         ┌────────────────────────────────────────────────────────┐
│ Order 14                  $19.97 │         │ Order 14                     Waiting for the merchant  $19.97 › │
│ East Sixth Noodles · 10:35 PM    │         │ East Sixth Noodles · 10:35 PM                                │
│ Waiting for the merchant       › │         ├────────────────────────────────────────────────────────┤
├──────────────────────────────────┤         │ Order 13                          Merchant accepted  $27.98 › │
│ Order 13                  $27.98 │         │ Barton Springs Burgers · 10:35 PM                            │
│ …                                │         └────────────────────────────────────────────────────────┘
```

- Grouped rows capped at 760 px. Each row has "Order N" in Headline, then the merchant and the time placed in Subhead ink-2. The time comes from the order's creation time, as h:mm AM/PM in tabular figures.
- The trailing side holds the status as plain ink-2 text (the neutral pill), the total in tabular figures, and a chevron.
- The whole row is the link, and its accessible name is exactly "Order N".
- No signal color appears on this screen.

### Order tracking

```
compact 390 (first screen)                   regular 1440
┌──────────────────────────────────────┐     Order 1042                       ● Live
│ Dropoff   Merchants  Your orders (SL)│     On its way to you          Display 34 rounded   ┌───────────────────────────┐
├──────────────────────────────────────┤     From Congress Tacos                              │                           │
│ Order 1042                    ● Live │     [■]━━━━━━━━━━━[●]┄┄┄┄┄┄┄┄┄┄[⌖]  route strip       │   map, muted, fills the   │
│ On its way to you          Display 28│     [ Cancel order ]  (Placed/Accepted only)         │   right column: height    │
│ From Congress Tacos                  │     Order status   (timeline)                        │   min(100vh − 160, 720)   │
│ [■]━━━━━━━━━━[●]┄┄┄┄┄┄┄┄┄[⌖]        │     ● Placed     10:33 PM · You                       │   sticky top 88           │
│ ┌──────────────────────────────────┐ │     ● Accepted   Merchant                             │                           │
│ │        map 4:3, muted            │ │     ◉ Picked up  Courier                              │                           │
│ │   ■ merchant  ● courier  ⌖ you   │ │     ○ Delivered                                       └───────────────────────────┘
│ └──────────────────────────────────┘ │     Order lines … Total $40.97                       Courier on the map, live.
│ Courier on the map, live.            │     Delivery address …
└──────────────────────────────────────┘     (left column 5/12)                               (right column 7/12)
  then: Cancel order, timeline, lines, address
```

- The h1 "Order N" is set in Title 2. Directly under it comes the status sentence in Display, then "From <merchant>" in Subhead ink-2, then the route strip, and on a phone the map. At 390x844 the status line and the strip sit above y = 300.
- At regular width the left column (5/12) holds the status line, strip, Cancel order, timeline, order lines and delivery address, and the right column (7/12) holds the map at the smaller of 100vh − 160 px and 720 px, sticky. The layout stacks by the main column's own width (a container query: below 880 px of content), not the viewport, so 200% text drops to the stacked layout.
- The status line is not a status region; it announces changes politely (`aria-live="polite"`). The "Live" / "Connecting" indicator stays the page's only status region; its dot is signal when live and ink-2 otherwise, and it does not pulse.
- The timeline keeps its "Order status" heading, which labels the list, and its step names. Done steps have a filled ink dot, the current step's name is ink semibold with a signal ring on its dot, and future steps have a hollow ink-2 dot. Each step shows its time in tabular figures and its actor in Subhead ink-2; the current customer's own steps say "You".
- Cancel order stays one press, as a secondary button with alert text and an alert edge.
- Before the first courier location, the caption under the map reads "Courier assigned; their location shows here once it arrives."

## The route strip

A horizontal strip under the status line: merchant square, courier dot and delivery pin, joined by a line and drawn with the same three glyphs as the map markers. It is the map reduced to one line, so it says where the order is before the map has loaded and on a phone where the map is further down. It lives only on the tracking screen and is hidden from assistive technology (`aria-hidden="true"`), since the status line and the timeline carry the same facts in words.

Its state is a pure function of the live-tracking state, next to the fold, and is tested like the fold.

| Status | Strip |
|---|---|
| Placed, Accepted, Preparing | the merchant square has a signal ring; the line is dotted ink-2 |
| Ready | the courier dot appears at the left third in signal, and the first segment fills |
| Picked up | the courier dot sits mid-strip; merchant to courier is solid signal, and the rest is dotted |
| Delivered | the whole line is solid ink and the pin is filled; no signal remains |
| Cancelled | the line is dashed ink-2 and stops at the step where the order stopped |

The glyphs are 16 to 20 px and the line flexes, so the strip fits at 320 px.

## Motion

Quiet everywhere, with one orchestrated moment.

- **The moment:** when a STATUS message advances the order, the strip's fill extends to its next position (240 ms, ease-out), the status line crossfades to its new text (150 ms) and the new step's ring appears (150 ms).
- **The courier** glides to each new location over 600 ms, at an even pace.
- **Everything else is static.** Controls change color on hover over 150 ms ease-out; a linked row changes its ground and stays where it is. Nothing scales on press, nothing fades in on scroll, and nothing loops: the live dot does not pulse.
- **Reduced motion** (`prefers-reduced-motion: reduce`): every transition and animation is off, the strip and the status line jump, the courier jumps, and nothing waits on an animation.

## Copy voice

- Plain, short and specific, in the glossary's words: customer, merchant, menu item, order, order status, courier, delivery address, live tracking. Never user, account, restaurant, driver, cart or dish.
- Headings name the thing ("Merchants", "Your orders", "Order 1042"). Buttons are a verb and an object ("Place order", "Cancel order", "Create customer", "Switch customer").
- Describe what people do on any device: "Choose the spot on the map", never "Click".
- Errors say what happened and what to do in one sentence, from the Problem Details `code`: "This merchant closed while you were ordering. Pick another merchant." Never raw codes, stack traces or "Something went wrong".
- Status copy: Placed "Waiting for the merchant", Accepted "Merchant accepted", Preparing "Being prepared", Ready "Ready, finding a courier" (once a courier is assigned, "Courier on the way to the merchant"), Picked up "On its way to you", Delivered "Delivered", cancelled by the system "Cancelled: the merchant did not accept in time".
- No exclamation marks, no "Oops", no emoji, no filler ("simply", "just", "seamless").

## Finish gate

Every UI change is checked against this list before its pull request opens.

1. **Widths** 1440, 1024, 768, 390 and 320: no sideways scroll, nothing overlapping or clipped, buttons full width on phones, the header one row at 390.
2. **Contrast** in light, dark and increased contrast: text 4.5:1 or better (the token table), control edges and signal graphics 3:1 or better.
3. **Keyboard:** every control reachable in reading order with the ink focus ring visible, the skip link first, no `tabindex` above 0, menu toggles report their state.
4. **Labels:** every control and field has a visible label or an accessible name; headings step h1, h2, h3; one h1 and one title per route; `<html lang="en">`.
5. **Targets** of at least 44 px outside running text.
6. **Text size:** at 200% text the header and the order bar wrap and nothing clips.
7. **Motion:** reduced motion respected; nothing animates on scroll.
8. **Copy** against the voice above.
9. **Tokens only:** no color value outside `index.css`, only the type scale's sizes, nothing off the spacing scale, one style of each component.
10. **Screenshots** at 1440 and 390 in light, 390 in dark, and one with increased contrast, in the pull request.
