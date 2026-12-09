FROM oven/bun:1.4.2-alpine AS build
WORKDIR /app
# The prepare script installs git hooks; there is no .git in the image, so skip it.
ENV HUSKY=0
# Workspace manifests first, so the dependency layer is cached until a lockfile or manifest changes.
COPY package.json bun.lock ./
COPY frontend/package.json frontend/
COPY packages/core/package.json packages/core/
COPY packages/jev/package.json packages/jev/
COPY server/package.json server/
RUN bun install --frozen-lockfile
COPY . .
RUN bun run build

# LibreDWG (GPL-3.0) turns an uploaded DWG into DXF. It has no Alpine package, so it is built from a pinned
# release tarball. The server only ever runs the finished `dwg2dxf` as a separate process; see
# docs/decisions/0032-libredwg-separate-process.md.
FROM oven/bun:1.4.2-alpine AS dwg
ARG LIBREDWG_VERSION=0.15
ARG LIBREDWG_SHA256=fa24ad4798fcb68ac3432bc6658f037a58d094bde764fa2ca32d86a25266b48d
RUN apk add --no-cache build-base curl pkgconf xz
WORKDIR /src
RUN curl --fail --location --silent --show-error --output libredwg.tar.xz \
      "https://github.com/LibreDWG/libredwg/releases/download/${LIBREDWG_VERSION}/libredwg-${LIBREDWG_VERSION}.tar.xz" \
    && echo "${LIBREDWG_SHA256}  libredwg.tar.xz" | sha256sum -c - \
    && tar -xJf libredwg.tar.xz --strip-components=1 \
    && rm libredwg.tar.xz
# Static library, so the program needs nothing beyond musl. Writing stays on: the CI image job makes its DWG
# fixture with dxf2dwg in this stage; only dwg2dxf is copied into the final image.
RUN ./configure --disable-shared --enable-static --disable-bindings --disable-docs --disable-python --disable-werror \
    && make -j"$(nproc)" \
    && strip programs/dwg2dxf programs/dxf2dwg \
    && programs/dwg2dxf --version

FROM oven/bun:1.4.2-alpine
WORKDIR /app
ENV NODE_ENV=production
# node_modules carries the @mortar/* workspace symlinks; all of packages/ ships so a
# future packages/jev workspace resolves without a Dockerfile change.
COPY --from=build /app/package.json /app/bun.lock ./
COPY --from=build /app/node_modules ./node_modules
COPY --from=build /app/packages ./packages
COPY --from=build /app/server ./server
COPY --from=build /app/frontend/dist ./frontend/dist
COPY --from=dwg /src/programs/dwg2dxf /usr/local/bin/dwg2dxf
EXPOSE 8080
# Runs with DATABASE_URL, TYPESAFE_API_KEY and PORT only.
CMD ["bun", "server/src/index.ts"]
