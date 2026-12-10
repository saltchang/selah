# syntax=docker/dockerfile:1

FROM node:26-trixie-slim AS web
WORKDIR /src
RUN npm install --global pnpm@12.28.0
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY frontend/apps/web/package.json frontend/apps/web/
RUN pnpm install --frozen-lockfile --ignore-scripts --filter web
COPY frontend/apps/web frontend/apps/web
RUN pnpm --filter web build

FROM rust:1.100.1-slim-trixie AS backend
ARG SELAH_COMMIT=unknown
WORKDIR /src
COPY rust-toolchain.toml Cargo.toml Cargo.lock ./
COPY backend backend
RUN --mount=type=cache,target=/usr/local/cargo/registry \
    --mount=type=cache,target=/src/target \
    SELAH_COMMIT=${SELAH_COMMIT} cargo build --release --locked --bin selah \
    && cp target/release/selah /selah

FROM gcr.io/distroless/cc-debian13:nonroot@sha256:46bae1955087b0be4992274c775bbc94896c664fad4a45c0ab0cbbb6d4cf47ea
COPY --from=backend /selah /usr/local/bin/selah
COPY --from=web /src/frontend/apps/web/dist /usr/share/selah/web
ENV SELAH_WEB__DIR=/usr/share/selah/web
EXPOSE 8080 9090
ENTRYPOINT ["selah"]
CMD ["serve"]
