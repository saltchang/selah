# syntax=docker/dockerfile:1

FROM node:26-trixie-slim@sha256:d1bc497dd8ceb2b022365a924f667bca16d1cfe64079911ede70f426a8346818 AS web
WORKDIR /src
COPY deploy/pnpm /opt/pnpm
RUN npm ci --prefix /opt/pnpm --no-audit --no-fund
ENV PATH=/opt/pnpm/node_modules/.bin:$PATH
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY frontend/apps/web/package.json frontend/apps/web/
COPY frontend/packages/api-client/package.json frontend/packages/api-client/
COPY frontend/packages/core/package.json frontend/packages/core/
COPY frontend/packages/i18n/package.json frontend/packages/i18n/
COPY frontend/packages/offline/package.json frontend/packages/offline/
COPY frontend/packages/styles/package.json frontend/packages/styles/
COPY frontend/packages/tokens/package.json frontend/packages/tokens/
COPY frontend/packages/ui/package.json frontend/packages/ui/
COPY frontend/packages/ui-domain/package.json frontend/packages/ui-domain/
RUN pnpm install --frozen-lockfile --ignore-scripts --filter "web..."
COPY frontend/apps/web frontend/apps/web
COPY frontend/packages frontend/packages
RUN pnpm --filter web build

FROM rust:1.100.1-slim-trixie@sha256:391b75c3f92c9be38199a8c5b93a4e05394f1b33e288aac99f327706f918a578 AS chef
WORKDIR /src
RUN cargo install cargo-chef --locked --version 0.1.78

FROM chef AS planner
COPY Cargo.toml Cargo.lock ./
COPY backend backend
RUN cargo chef prepare --recipe-path recipe.json

# The dependencies build in their own layer, which stays cached until Cargo.lock or a manifest changes.
FROM chef AS backend
COPY rust-toolchain.toml ./
COPY --from=planner /src/recipe.json recipe.json
RUN cargo chef cook --release --locked --recipe-path recipe.json --bin selah
COPY Cargo.toml Cargo.lock ./
COPY backend backend
# Declared after the dependency layer, so a new commit rebuilds only the workspace crates.
ARG SELAH_COMMIT=unknown
RUN SELAH_COMMIT=${SELAH_COMMIT} cargo build --release --locked --bin selah \
    && cp target/release/selah /selah \
    && mkdir /score-files

FROM gcr.io/distroless/cc-debian13:nonroot@sha256:147226966a55b5d45e282d5c504872f2b0abcc2ef2a3a7eba44f8e175f872bdd
COPY --from=backend /selah /usr/local/bin/selah
COPY --from=web /src/frontend/apps/web/dist /usr/share/selah/web
# The volume of the score files takes the owner of this directory when Docker creates it.
COPY --from=backend --chown=nonroot:nonroot /score-files /var/lib/selah/score-files
ENV SELAH_WEB__DIR=/usr/share/selah/web SELAH_STORAGE__DIR=/var/lib/selah/score-files
EXPOSE 8080 9090
USER nonroot
ENTRYPOINT ["selah"]
CMD ["serve"]
