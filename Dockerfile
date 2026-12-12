# syntax=docker/dockerfile:1

FROM node:25-alpine AS web-build
WORKDIR /src/web
COPY web/package.json web/package-lock.json ./
RUN npm install --global npm@11.6.2 && npm ci
COPY web/ ./
RUN npm run build

FROM golang:1.26-alpine AS server-build
WORKDIR /src
COPY go.mod go.sum ./
RUN go mod download
COPY . ./
COPY --from=web-build /src/internal/webassets/dist ./internal/webassets/dist
RUN CGO_ENABLED=0 go build -trimpath -ldflags='-s -w' -o /out/faintly ./cmd/faintly

FROM alpine:3.22
RUN addgroup -S faintly && adduser -S -G faintly -h /nonexistent faintly \
    && mkdir /data && chown faintly:faintly /data
COPY --from=server-build /out/faintly /usr/local/bin/faintly
USER faintly
ENV FAINTLY_LISTEN_ADDR=0.0.0.0:8080 \
    FAINTLY_DATA_DIR=/data
VOLUME ["/data"]
EXPOSE 8080
HEALTHCHECK --interval=30s --timeout=3s --start-period=5s --retries=3 \
  CMD wget -q -O /dev/null http://127.0.0.1:8080/health/live || exit 1
ENTRYPOINT ["/usr/local/bin/faintly"]
