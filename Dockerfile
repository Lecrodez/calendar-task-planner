FROM golang:1.27.1-alpine AS build

WORKDIR /app

COPY go.mod go.sum ./
RUN go mod download

COPY cmd ./cmd
COPY internal ./internal
ARG BUILD_VERSION=dev
RUN go build -ldflags "-X main.version=${BUILD_VERSION}" -o /out/planner ./cmd

FROM alpine:3.18.2

COPY --from=build /out/planner usr/local/bin/planner

ENV HTTP_ADDR=:8080
CMD ["/usr/local/bin/planner"]