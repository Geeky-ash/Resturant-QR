---
version: 1
slug: "app-t-token"
primary_target: "app/t/[token]"
related_targets: ["app/t/[token]/order/[orderId]","app/kitchen","app/admin"]
---

# Vinanti guest menu (and every page in the same world)

Scope: guest menu `/t/[token]` in Persuade mode, with the order tracker, kitchen board, admin, start, credits and staff gate in the same world. Kitchen and admin are in a working register: same materials, no scroll theatre.
Audience: diners at their table on their own phone, in daylight and in dim bar light; staff on tablets and laptops.
Action: add dishes, then place the order. Also call staff, ask for the bill, and track the order.
Constraints:
- Every dish keeps its veg or non-veg mark.
- Photos are marked representative.
- No invented claims.
- Only openly licensed fonts (Runiga is personal-use only).
- $0 hosting.
- Motion respects reduced-motion settings.

## Direction contract

THESIS: Vinanti's menu is the back-bar of a luxury spirits house: each section is a die-cut paper label on bottle-green glass, engraved in fine gilt rules. It refuses the delivery-app pattern of a dark photo hero, pill tabs and a column of identical photo cards.

OWN-WORLD:
- Ground: bottle-green glass, deep and slightly lit from above.
- Labels: cream paper lit by a soft printed highlight. No grain texture anywhere.
- Colours: ink for text. Oxblood is reserved for the commit actions (Add, Place order). Gilt foil carries double hairline rules, seals and state.
- Type: Elsie Swash Caps for display, Elsie for dish names, Jost for working text and tracked small caps.
- Components: die-cut arched labels, engraved double-rule frames, gilt wax-seal medallions, oval vignettes.

STORY:
- The guest sees Vinanti's label with their table's seal and knows they can order from here.
- They browse section labels and add dishes with oxblood seals. Dishes in the order wear a gilt tab.
- They review the order sheet, add a note, and press Place order. A seal stamps.
- The tracker shows the order label collecting a stamp at each stage.
- Sold-out dishes stay visible under an overprint stamp. A cancelled order is stamped VOID.

FIRST VIEWPORT (390×844):
- Bottle-green ground.
- A centred die-cut cream label about 60% tall, containing:
  - a gilt ribbon reading "Restaurant & Bar · Panjim";
  - "Vinanti" at about 72px in oxblood swash caps;
  - the cuisine line;
  - an oval-vignetted hero dish.
- A gilt table seal overlaps the label's shoulder.
- Below the label: Call staff and Bill as gilt-outlined tags, then the start of the sticky neck strip of sections.
- The primary action: the first dish row and its Add seal start within the first scroll. The cart bar rises once an item is added.

FORM:
- Assigned direction "The Feni Label", position 6 of the grounded list. seed:8955a313dfb48d98
- Signature interaction: as the guest scrolls, the hero label lifts and recedes while its name condenses into the sticky bottle-neck strip, a scroll-driven morph. Each section label settles onto the glass as it enters: it straightens from a slight tilt and its gilt rule draws itself. Placing the order presses the seal once.
- Motion grammar:
  - Exponential ease-out, 450–700ms.
  - Content is visible by default.
  - Reduced motion turns it all off.

FINISH: unreviewed and undocumented is unfinished; this build ends with the finish review, the verdict, DESIGN.md, and every shipping raster carrying its provenance
