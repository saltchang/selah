# syntax=docker/dockerfile:1

# Storybook builds to the same static files on every platform, so it builds once on the build platform without QEMU.
FROM --platform=$BUILDPLATFORM node:26-trixie-slim@sha256:d1bc497dd8ceb2b022365a924f667bca16d1cfe64079911ede70f426a8346818 AS storybook
WORKDIR /src
COPY deploy/pnpm /opt/pnpm
RUN npm ci --prefix /opt/pnpm --no-audit --no-fund
ENV PATH=/opt/pnpm/node_modules/.bin:$PATH
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY frontend/apps/storybook/package.json frontend/apps/storybook/
COPY frontend/apps/web/package.json frontend/apps/web/
COPY frontend/packages/api-client/package.json frontend/packages/api-client/
COPY frontend/packages/core/package.json frontend/packages/core/
COPY frontend/packages/i18n/package.json frontend/packages/i18n/
COPY frontend/packages/offline/package.json frontend/packages/offline/
COPY frontend/packages/styles/package.json frontend/packages/styles/
COPY frontend/packages/tokens/package.json frontend/packages/tokens/
COPY frontend/packages/ui/package.json frontend/packages/ui/
COPY frontend/packages/ui-domain/package.json frontend/packages/ui-domain/
RUN pnpm install --frozen-lockfile --ignore-scripts --filter "storybook..."
COPY frontend/apps/storybook frontend/apps/storybook
COPY frontend/apps/web frontend/apps/web
COPY frontend/packages frontend/packages
RUN pnpm --filter storybook build

FROM nginxinc/nginx-unprivileged:1.30.6-alpine-slim@sha256:5d8bb9437d74a600ec5dbf90c035451c724dc33eac8d3a71078f6f8612c345f6
COPY --from=storybook /src/frontend/apps/storybook/storybook-static /usr/share/nginx/html
