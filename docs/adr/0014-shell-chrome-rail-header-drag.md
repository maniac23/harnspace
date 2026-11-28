# Shell chrome: no toolbar, a draggable header, an 88px rail

Status: accepted

All twelve views opened with a 52px toolbar: a title on the left, actions on the right, a hairline. The design system's `PageHeader` replaces it with breadcrumb, `title-1`, description and local actions that scroll with the content, and it rejects any strip above itself. Removing the toolbar leaves the window with no titlebar to drag — `hiddenInset` puts the traffic lights over an inset panel, not over a bar — and the sidebar with no collapsed form.

So **the sidebar's traffic-light row and the page header are the drag regions.** Nothing is reserved above the header: the panel's first child sits flush to its rounded corner, and a pinned banner (a scan that failed) is flush too. Controls inside those regions opt out with `no-drag` — the sidebar toggle, the header's breadcrumb line and action cluster — and the banner opts out entirely, because its `Rescan` has to stay clickable at the window's edge.

The sidebar collapses to an **88px rail**, not 64: the traffic lights span x16–68, and an 88px rail leaves a 20px gap to its right edge, while a 64px rail puts its icons underneath them. The toggle rides the traffic-light row while the sidebar is open, on a row whose centre is the lights' centre, and moves to the page header's breadcrumb line once it is collapsed. `⌘\` does the same from the keyboard and the state persists across launches.

The sidebar itself is 280px when open and carries a brand block, a `Search ⌘K` row, three groups — Overview, Inventory, System — and a footer with scan freshness and a `Rescan` action. Freshness lives there rather than in a toolbar, because a toolbar no longer exists and because "what am I looking at" belongs with navigation.

## Considered options

- **Keep the 52px toolbar and put the design system's `PageHeader` inside it.** Two headers stacked, and the toolbar exists only to hold what the header already holds. Rejected.
- **Reserve a 28px drag strip above the header.** The first attempt, and it works — but it spends 28px of every screen on a band that paints nothing, and it made a pinned banner float below the window edge instead of touching it.
- **Drop the rail; keep the sidebar at 280 always.** Simplest, and it is what the design system ships. Rejected: twelve sections of navigation on a 1280px window is a sixth of the content width, and the collapse is what buys the Skills master-detail and the MCP table their room.
- **A 64px rail.** Rejected on geometry: the traffic lights end at x=68, so a 64px rail puts every icon in their column.

## Consequences

- Header text is not selectable, and double-click-to-zoom does not work on it — Electron does not forward that gesture for drag regions. This is the price of having no titlebar.
- Every view loses its toolbar, and with it the per-view `data-testid` hooks and the toolbar assertions in the view tests. Those are rewritten by the chrome work, not preserved.
- With a failed scan, the banner owns the top edge, so the header — and the toggle with it — shifts down by the banner's height.
- The rail is app geometry, not the design system's: its `Sidebar` is 280 and always open. The rail's width lives in the `rail` token, and the collapsed `Sidebar` adds the rail form. Its `head-action` slot is where the toggle goes when expanded, which is why the port was cheap.

**Falsifier.** If dragging the header turns out to be undiscoverable — reports of "the window won't move" — the fallback is the reserved strip, and the cost is 28px on every screen. Reopen this ADR with the report.
