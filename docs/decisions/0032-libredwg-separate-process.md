# 0032. A DWG upload is converted by LibreDWG's dwg2dxf, run as a separate process built into the image

Contents:

1.  [Context](#context)
1.  [Decision](#decision)
1.  [Consequences](#consequences)
1.  [Alternatives](#alternatives)
1.  [References](#references)

## Context

Managers hold floor plans as AutoCAD DWG files, and Mortar read DXF only. LibreDWG converts DWG to DXF but is licensed GPL-3.0, while Mortar's code is MIT. It has no Alpine package, and the live service runs the Alpine image with 512 MB of memory and no swap.

## Decision

The `Dockerfile` builds LibreDWG 0.15 from its release tarball, checked against a pinned SHA-256, in a build stage, and copies only `dwg2dxf` into the final image. The server (`server/src/dwg.ts`) runs `dwg2dxf` as its own process on a temporary file, and links none of LibreDWG's code.

## Consequences

- A Manager can upload a DWG in Settings, Layouts. A file that cannot be converted gets the existing Save As DXF message.
- Distribution: the repository ships a `Dockerfile` that downloads and builds LibreDWG, and Render builds the image for the live service. Nobody publishes the image. The MIT code stays MIT because the tool is a separate program that Mortar only starts and reads the output of.
- Whoever publishes or hands on a built image (a registry, a download, a customer deployment) distributes LibreDWG and must give the recipient the GPL-3.0 text and the source, here the pinned tarball, and keep its notices. That duty covers LibreDWG only, not Mortar's MIT code.
- Accepted risk: `dwg2dxf` is a C parser run on an uploaded file. The upload is Manager-only, the process is separate and short-lived (20 s, 256 MB of memory, one at a time, 10 MB in and 10 MB out), and it receives no secrets in its arguments or environment.
- The final image grows by one 21.7 MB file. Only the `image` CI job proves the real conversion, and its build stage is cached.

## Alternatives

| Option                        | Why not                                                                                     |
| ----------------------------- | ------------------------------------------------------------------------------------------- |
| Keep DXF only                 | Managers must re-save every drawing, and the owner asked for DWG upload.                    |
| Link LibreDWG into the server | It would tie the MIT code to GPL-3.0 and run an untrusted parser inside the server process. |
| A paid converter service      | Sends floor plans to a third party and adds a cost and a secret.                            |
| Convert in the browser        | It would ship GPL code to every browser, and no maintained browser build was checked.       |

## References

- #215: DWG upload by conversion on the server.
- [`Dockerfile`](/Dockerfile): the `dwg` build stage, version and checksum.
- [`server/src/dwg.ts`](/server/src/dwg.ts): the converter call and its limits.
- [`docs/cad/README.md`](/docs/cad/README.md): what a Manager uploads.
