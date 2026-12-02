# syntax=docker/dockerfile:1
FROM rust:1.96-bookworm AS build
WORKDIR /app
COPY Cargo.toml Cargo.lock build.rs ./
COPY migrations ./migrations
COPY src ./src
RUN --mount=type=cache,target=/usr/local/cargo/registry cargo build --release --locked

FROM debian:bookworm-slim
COPY --from=build /app/target/release/gpx-tracer /usr/local/bin/gpx-tracer
USER 65532:65532
EXPOSE 3000
ENTRYPOINT ["gpx-tracer"]
