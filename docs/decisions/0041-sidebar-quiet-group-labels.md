# 0041. The sidebar groups its links under quiet labels that never fold

Contents:

1.  [Context](#context)
1.  [Decision](#decision)
1.  [Consequences](#consequences)
1.  [Alternatives](#alternatives)
1.  [References](#references)

## Context

Staff could not find Upload Document, Add Bookings or Forecast in a flat sidebar that showed only each desk's core pages. Fold-down group cards with icon tiles, descriptions and a drop slot fixed discovery but broke the Soft Ledger look, hid Team and Forecast behind a closed group, and repeated the profile menu and the Add menu.

## Decision

The sidebar shows every page a role may open, except Settings, under three quiet `v2/Nav Group Label` headings: Work, Bring In and Plan. A label is muted text with no icon, description or fold, and the collapsed rail shows a hairline in its place. Settings stays in the profile menu, and Upload Document, New Booking and Import A Sheet stay in the Add menu.

## Consequences

- Upload Document, Add Bookings, Team and Forecast are one click away for the roles that open them.
- The sidebar keeps the flat `v2/Nav Link` rows, so it reads like the rest of Soft Ledger.
- No group state lives in `localStorage`, and no page hides behind a closed group.
- A role's link list is longer, so a 720 px tall window scrolls the links before the profile trigger.
- Bring In pages appear in both the sidebar and the Add menu.

## Alternatives

| Option                                                  | Why not                                                                                      |
| ------------------------------------------------------- | -------------------------------------------------------------------------------------------- |
| A flat list of each desk's core pages                   | Staff missed Upload Document, Add Bookings and Forecast, which sat only in menus.            |
| Fold-down group cards with descriptions and a drop slot | The cards read as machine-made, closed groups hid pages, and the slot repeated the Add menu. |
| An Account group holding Settings                       | The profile menu already holds Settings, so the group repeated it.                           |

## References

- #558: the owner's review of the grouped sidebar and this change.
- #491 and #548: the fold-down groups and drop slot this replaces.
- [`docs/DESIGN.md`](/docs/DESIGN.md#sidebar): the sidebar and navigation specification.
- `frontend/src/components/layout/SidebarGroup.tsx` and `sidebarGroupsFor` in `frontend/src/lib/persona.tsx`.
