---
name: Vinanti Restaurant & Bar
description: Table ordering for a Panjim restaurant and bar, dressed as the back-bar of a spirits house.
colors:
  glass: "#123229"
  glass-hi: "#1b4537"
  glass-lo: "#0a1f19"
  paper: "#f4ead3"
  paper-hi: "#fbf4e3"
  paper-2: "#ebdfc3"
  paper-3: "#e0d0ab"
  ink: "#1c1712"
  ink-2: "#4a3e30"
  ink-3: "#6b5b47"
  oxblood: "#82261f"
  oxblood-deep: "#661b16"
  on-oxblood: "#fbf1dc"
  gilt: "#c9a050"
  gilt-hi: "#e2c27a"
  gilt-ink: "#7a561a"
  glass-text: "#f1e7d0"
  glass-text-2: "#c6cdb9"
  glass-text-3: "#9fae9c"
  veg: "#2c7a36"
  nonveg: "#b23a1e"
typography:
  display:
    fontFamily: "'Elsie Swash Caps', 'Elsie', 'Iowan Old Style', Georgia, serif"
    fontSize: "clamp(4.1rem, 19vw, 5.6rem)"
    fontWeight: 400
    lineHeight: 0.92
    letterSpacing: "-0.01em"
  title:
    fontFamily: "'Elsie Swash Caps', 'Elsie', Georgia, serif"
    fontSize: "2.2rem"
    fontWeight: 400
    lineHeight: 1.1
  dish:
    fontFamily: "'Elsie', 'Iowan Old Style', Georgia, serif"
    fontSize: "1.2rem"
    fontWeight: 400
    lineHeight: 1.25
  body:
    fontFamily: "'Jost Variable', 'Jost', system-ui, sans-serif"
    fontSize: "16px"
    fontWeight: 400
    lineHeight: 1.5
  label-caps:
    fontFamily: "'Jost Variable', 'Jost', system-ui, sans-serif"
    fontSize: "0.72rem"
    fontWeight: 560
    letterSpacing: "0.22em"
rounded:
  sm: "8px"
  md: "14px"
  pill: "999px"
  shoulder: "40px 40px 14px 14px"
  arch: "999px 999px 16px 16px / 132px 132px 16px 16px"
spacing:
  xs: "6px"
  sm: "10px"
  md: "16px"
  lg: "22px"
  xl: "32px"
components:
  button-primary:
    backgroundColor: "{colors.oxblood}"
    textColor: "{colors.on-oxblood}"
    rounded: "{rounded.pill}"
    padding: "0 20px"
    height: "44px"
  button-primary-hover:
    backgroundColor: "{colors.oxblood-deep}"
  button-ghost:
    textColor: "{colors.glass-text}"
    rounded: "{rounded.pill}"
    padding: "0 20px"
    height: "44px"
  add-pill:
    backgroundColor: "{colors.oxblood}"
    textColor: "{colors.on-oxblood}"
    rounded: "{rounded.pill}"
    height: "40px"
  field:
    backgroundColor: "{colors.paper-hi}"
    textColor: "{colors.ink}"
    rounded: "{rounded.sm}"
    padding: "11px 12px"
  label-card:
    backgroundColor: "{colors.paper}"
    textColor: "{colors.ink}"
    rounded: "{rounded.arch}"
  section-label:
    backgroundColor: "{colors.paper}"
    textColor: "{colors.ink}"
    rounded: "{rounded.shoulder}"
---

# Design System: Vinanti Restaurant & Bar

## Overview

**Creative North Star: "The Back-Bar Label"**

Every screen is a bottle on a lit back-bar. The ground is dark bottle-green glass, lit from above. On it sit cream paper labels with an arched die-cut top, framed by an engraved double gilt rule. Gilt wax seals mark state (the table, the order count, a stage reached). Oxblood is the ink of commitment: it appears only where pressing it does something (Add, Place order, Start cooking).

It refuses the delivery-app pattern of white cards, coloured chips and floating action buttons. A guest scanning the QR at the table should feel they are reading the restaurant's own printed label, in daylight or under bar lighting. Staff surfaces live in the same house, working hours: the kitchen board is glass with paper tickets you can read across the pass, and admin is the paper ledger itself.

Motion is physical and unhurried. Labels are pressed onto the glass on arrival. Seals stamp in. The hero label recedes into a sticky "neck" strip as you scroll, and menu sections settle as they arrive while their gilt rule draws in. Everything eases out exponentially and nothing bounces.

**Key Characteristics:**
- Bottle-green glass ground, cream paper labels, gilt engraving, oxblood for commit actions.
- Arched die-cut labels, shouldered section labels, arched photo windows, scalloped wax seals.
- Elsie Swash Caps for the name and page titles, Elsie for dish names, Jost for everything you operate.
- Scroll-linked hero, settling sections, a seal press on order placement, stamps on the order tracker.

## Colors

The palette uses three materials (glass, paper, gilt) and one ink of action (oxblood).

### Primary
- **Oxblood** (#82261f): every commit action, including Add, steppers, Place order, Start cooking and the cart seal. It is also the name on the label and the VOID overprint. It deepens to **Oxblood Deep** (#661b16) on hover. Text on it is **Oxblood Cream** (#fbf1dc).

### Secondary
- **Gilt** (#c9a050): engraved rules, seal faces, frames, the active-section underline and focus rings on glass. **Gilt Light** (#e2c27a) is the gilt that reads as text on glass (titles, links). **Gilt Ink** (#7a561a) is the gilt that reads as text on paper (quantities, small labels).

### Neutral
- **Bottle Glass** (#123229): the page ground, lifted by **Glass Light** (#1b4537) at the top and sunk into **Glass Deep** (#0a1f19) at the bottom, as radial light.
- **Label Paper** (#f4ead3): every label, sheet, ticket and the admin ground. **Paper Light** (#fbf4e3) is the printed highlight and the field fill. **Paper Shade** (#ebdfc3) and **Paper Edge** (#e0d0ab) are quiet fills and empty states.
- **Ink** (#1c1712), **Ink Soft** (#4a3e30) and **Ink Faint** (#6b5b47) are text on paper.
- **Glass Text** (#f1e7d0), **Glass Text Soft** (#c6cdb9) and **Glass Text Faint** (#9fae9c) are text on glass.
- **Veg** (#2c7a36) and **Non-veg** (#b23a1e) are the Indian diet marks only. They are required on every dish and never used decoratively.

**The One Ink Rule.** Oxblood means "this does something". Never use it for decoration, section headers or status that cannot be pressed (the label name and the VOID stamp are the two printed exceptions).

**The Surface Swap Rule.** A `.paper` surface re-points the working colours (text, lines, focus, alerts) to their ink versions. Build new labels on that class rather than hand-picking ink colours.

## Typography

**Display Font:** Elsie Swash Caps (fallback Elsie, Iowan Old Style, Georgia)
**Dish Font:** Elsie
**Working Font:** Jost Variable

The pairing is a free, openly licensed stand-in for a swash display serif (Runiga, which is personal-use only and must not ship). The swash capitals carry the label; Jost carries everything a hand operates.

### Hierarchy
- **Display** (400, clamp 4.1–5.6rem, line height 0.92): the restaurant name on the hero label only.
- **Title** (Elsie Swash Caps 400, about 2.2–2.5rem): section names, page titles, the kitchen and admin mastheads, "Sent to the kitchen".
- **Dish** (Elsie 400, 1.1–1.5rem): dish names, ticket table names, order numbers (the order number goes up to 4.4rem on the tracker).
- **Body** (Jost 400–560, 16px, line height 1.5): descriptions, buttons, prices, form text. Tabular lining numerals everywhere.
- **Label caps** (Jost 560, 0.72rem, tracking 0.22em, uppercase): printed small type that sits inside a ribbon or below a title ("22 DISHES"). It is never placed above a heading.

**The Ribbon Rule.** Tracked capitals live inside a printed object (the oxblood ribbon, a seal) or under the thing they describe. A small caps line floating above a heading is a kicker, and kickers are not part of this system.

## Layout

The guest menu is a single column (max 620px) at every width: guests are on phones. Desktop gets the same label, centred on more glass. Order of the guest page:
1. Hero label.
2. Service tags (Call staff, Ask for the bill, Track your order).
3. Sticky neck strip with search, Veg only and the section tabs.
4. House favourites shelf, then one paper label per menu section.
5. Footer.

The cart bar floats at the bottom once something is in the order.

Staff surfaces are wider:
- **Kitchen board:** three columns (New, Cooking, Ready to serve) above 900px, one column below.
- **Admin:** max 1180px, with a masthead, tabs and content sections.
- **Dish grid:** two columns at desktop, one on a phone.
- **QR cards:** fill a grid and print three to a row.

Spacing runs on 6, 10, 16, 22 and 32px. Labels pad 24–30px, inside an engraved frame inset 7–8px from the edge.

**The Phone-First Rule.** Every guest screen is designed at 390×844 first; the hero label and both service tags fit the first viewport, and the first dish arrives within one scroll.

## Elevation & Depth

Depth is physical: paper labels sit on glass with a soft lift shadow, a short contact shadow plus a long diffuse one (`--lift`). Seals carry a drop shadow so they read as raised wax. Sheets rise from the bottom over a dimmed, lightly blurred glass backdrop. Admin, being all paper, uses borders instead of shadows except on QR cards.

**The Label Lift Rule.** Only labels, seals and sheets cast shadows. Buttons, tags and rows stay flat on their surface.

## Shapes

- **Arch** (the label die-cut): a wide elliptical top with 16px bottom corners. Used for the hero label, the order tracker label, the PIN card, the seal-press label and the QR cards.
- **Shoulder** (40px top, 14px bottom): menu section labels, kitchen tickets and start-page links.
- **Arched window** (a semicircle top equal to half the width, small bottom corners): every dish photo, shelf photo and thumbnail.
- **Oval vignette**: the single hero photo, ringed with engraved gilt ticks.
- **Pill** (999px): every button, tag, stepper and toggle.
- **Seal**: a 36-scallop wax edge around a gilt (or oxblood) disc with a double ring.

**The Arch Math Rule.** Arched windows are written as half-width radii (for example 52px on a 104px window), never as `999px … / …` shorthand. That shorthand gets scaled down by the browser and comes out nearly square.

## Components

### Buttons
- **Primary:** an oxblood pill (44px, 54px when full width) with a faint inner gilt line. It darkens on hover and presses to 96% on tap.
- **Ghost:** a transparent pill with a gilt hairline border that warms to full gilt on hover. Used for secondary moves (Done, Order something else, Kitchen board).
- **Danger:** an outline in the error colour, pushed to the left of a form's actions.

### Chips (service tags)
Glass pills with a gilt hairline and a line icon: Call staff, Ask for the bill, and Track your order with a pulsing gilt dot. The Veg only toggle turns into paper when on.

### Cards / Containers
- **Hero label:** an arched label with a double gilt frame and an oxblood hairline inside it. Inside it:
  - an oxblood ribbon;
  - the swash name;
  - the cuisine line;
  - an engraved rule with a centre lozenge;
  - the oval vignette;
  - the address.
- **Table seal:** pressed over the lower right of the vignette, and turns as the label recedes.
- **Section label:** a shouldered paper label with an inner gilt border. It holds the title, a dish count in caps underneath, and a rule that draws in. Dish rows inside are separated by hairlines.
- **Order tracker:** an arched label with the order number in Elsie. Each stage gets a gilt stamp when done, an oxblood stamp when current, and a dashed ring while still to come. Cancelled orders keep their content under a VOID overprint struck across the number.
- **Kitchen ticket:** a shouldered paper ticket with:
  - the table name in Elsie;
  - an age chip (paper, amber when warm, oxblood when late);
  - ink quantity discs;
  - an amber note strip;
  - an oxblood action that fills the width.

### Inputs / Fields
Paper Light fill, ink text, 8px corners, a hairline border that turns gilt-ink with a soft gilt glow on focus. The caret is oxblood. The font is held at 16px so iOS does not zoom.

### Navigation
- **Guest neck strip:** a sticky glass bar. The brand ("Vinanti · Table N") fades in as the hero label recedes. Section tabs are text buttons whose gilt underline scales in on the active one, and the row fades out at its right edge.
- **Admin:** text tabs with the same gilt underline.

### Seal Press (signature)
Placing an order shows a small arched label, "Sent to the kitchen", with the order number, table and total underneath. An oxblood seal with a tick stamps onto its lower edge. Then the page moves to the tracker after 1.5s (0.6s with reduced motion).

### Table bill
The same arched paper label as the tracker. "Your bill" in the display face, the total under it in large oxblood serif, then the table and order count on one plain line (no ribbon above the heading). Each order is a round with a hairline above it. The UPI Pay button is the one oxblood action; the QR sits on white in a gilt-edged square so any phone can read it. Once staff close the table, an oxblood seal stamps on a "Thank you" label.

### Portions and the bar
- Dishes with a half portion show "₹X half · ₹Y full". Their Add button opens the dish sheet, which has one row and stepper per portion.
- Drinks carry no veg mark. Sections made only of drinks come after the food, under a gilt "From the bar" heading set between two rules on the glass.
- On kitchen tickets, a half portion gets a solid ink pill and a full portion an outlined one, so a half stands out on a busy pass. Drinks get a small glass "Bar" tag.

### Dish by dish
- Kitchen tickets track each dish separately. Tapping a dish moves it In queue → Cooking → Ready, and a third tap puts it back in the queue to undo a slip.
  - The tick box shows where a dish is: empty while in queue, an oxblood ring with a dot while cooking (the name goes bold), and filled with a tick once ready (the name is struck through).
  - A muted label at the end of the line names the state.
- On the guest tracker, once any dish is started, each dish gets its own pill: outlined "In queue", gilt "Cooking" with a still dot, oxblood "Ready". The step then reads "Cooking in turn", with a sentence saying which dishes are on the fire, which are ready and which are next.
- No pulsing dots: the words carry the state.

### Staff bills and sales
- **Bill cards:** paper-2 cards in a grid. "Mark paid and close table" turns into Paid by: Cash / UPI / Card.
- **Sales:** period buttons use the existing segmented control (it scrolls sideways on phones). Below them, stat tiles and ledger tables. Revenue by day is drawn as a thin gilt rule behind each figure, not as a chart.
- **Printed ticket:** black on white, 72mm wide, named `@page ticket` (80mm roll). It has the table in large bold type, dashed rules between parts, and nothing from the screen design.
- **Printed bill:** the same roll and rules as the ticket. Restaurant, address and GSTIN at the top, then "Tax invoice" (or "Bill" without GST), bill number, items, subtotal, service charge, CGST and SGST, round off, and the total in bold. It is placed straight in `<body>`, so it prints from inside an open sheet too.
- **Held first order:** a ticket waiting for a table check has a dashed oxblood outline and a light oxblood note. It has no tick boxes until staff tap Confirm table. Guests see an extra "With your server" step at the top of the tracker.
- **Tax on the guest bill:** the extra lines (dishes, service charge, GST, round off) sit in small ink-2 type above the "To pay" double rule. The service charge is a bordered checkbox row written as a choice, never a line already added.

## Do's and Don'ts

### Do:
- **Do** build every new surface out of glass, paper labels, gilt rules and seals; reach for the arch, shoulder and arched window before any plain rectangle.
- **Do** keep oxblood for things that can be pressed.
- **Do** show the veg or non-veg mark on every dish, wherever it appears.
- **Do** ease motion out exponentially (cubic-bezier(0.16, 1, 0.3, 1)), 450–900ms. Turn scroll-linked motion off under reduced motion so every section shows settled.
- **Do** keep content visible without JavaScript: entrance states only apply under the `motion` class.

### Don't:
- **Don't** put a small caps kicker above a heading; tracked caps belong in a ribbon, a seal, or below the title.
- **Don't** add paper grain or noise textures; paper is a soft printed highlight, not a texture.
- **Don't** use unicode glyphs as icons; use the line-icon set in `components/ui.tsx`.
- **Don't** use bounce or elastic easing; seals press with keyframed weight, not an overshooting curve.
- **Don't** ship the Runiga font or any font without an open licence.
- **Don't** use gradient text or coloured side stripes on cards.
