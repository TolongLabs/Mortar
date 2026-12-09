# Drawing floor plans for the 3D unit view

Mortar turns an AutoCAD floor plan into the walk-in 3D view of a unit. It reads the drawing by layer name, so the shapes must sit on the layers below. Anything on other layers is ignored.

## Save as DXF from AutoCAD

Mortar accepts DXF and DWG. Upload the saved drawing in Settings > Layouts. A DWG is converted to DXF on the server with LibreDWG's `dwg2dxf` (10 MB at most, 20 seconds, and the converted drawing must also stay under 10 MB); if it cannot be converted, Mortar asks you to use **File > Save As**, pick a DXF type (for example "AutoCAD 2013/LT2013 DXF"), and upload that file instead. DXF is the safest choice for a drawing that fails.

Draw in millimetres. If the drawing is in metres, centimetres, inches or feet Mortar converts it; if the unit is not set it assumes millimetres and shows a warning.

## Layers

| Layer      | What goes on it                                                                                                                    | Required                                            |
| ---------- | ---------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------- |
| `M-WALL`   | One closed polyline around each wall (the solid wall, outline only). Walls 75 to 300 mm thick. Height is 2,800 mm.                 | Yes                                                 |
| `M-ROOM`   | One closed polyline per room, plus one text (TEXT or MTEXT) inside it with the room type.                                          | Yes                                                 |
| `M-DOOR`   | One line or one closed rectangle per door, laid across the wall opening. Opening height 2,100 mm.                                  | No, but a unit without doors has no way in          |
| `M-WINDOW` | Same as doors. Sill 900 mm, top 2,100 mm.                                                                                          | No                                                  |
| `M-FURN`   | A block (INSERT) or point named after a furniture slot, for example `SOFA`, to fix where that piece stands and which way it faces. | No. Without it Mortar places furniture by room type |

Room type text must be one of: `LIVING`, `DINING`, `KITCHEN`, `BED`, `MASTER BED`, `BATH`, `YARD`, `BALCONY`. A room with other text is skipped and a warning says so.

A door or window must overlap the wall it opens (within 50 mm); one that touches no wall is ignored with a warning.

## Site plan

For a whole floor, draw one closed polyline per unit on layer `M-UNIT` and put a text inside each reading `<UNIT> <LAYOUT>`, for example `A-05-01 A`. Upload it in Settings > Layouts as the site plan. A mapping you set in Settings always wins over the site plan.

## If an upload is refused

The message names the layers Mortar found and the ones it needs. Rename the layers in AutoCAD (LAYER command), save as DXF again and upload.

## Samples

`docs/cad/samples/` holds three made-up drawings you can open and copy from: `layout-a.dxf` (3 bedrooms), `layout-b.dxf` (2 bedrooms) and `site-plan.dxf`. They are written by `node scripts/make-sample-dxf.mjs`.
