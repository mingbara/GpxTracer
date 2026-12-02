{
  description = "Development environment for GPX Tracer";

  inputs.nixpkgs.url = "github:NixOS/nixpkgs/nixos-unstable";

  outputs = { nixpkgs, ... }:
    let
      systems = [ "x86_64-linux" "aarch64-linux" "x86_64-darwin" "aarch64-darwin" ];
    in {
      devShells = nixpkgs.lib.genAttrs systems (system:
        let pkgs = import nixpkgs { inherit system; };
        in {
          default = pkgs.mkShell {
            packages = with pkgs; [
              cargo rustc rustfmt clippy
              nodejs_22 pnpm_10
              postgresql_17
              docker-client docker-compose
            ];

            shellHook = ''
              export PGHOST="''${PGHOST:-127.0.0.1}"
              export PGPORT="''${PGPORT:-''${GPX_DB_PORT:-15432}}"
              export PGDATABASE="''${PGDATABASE:-gpx_tracer}"
              export PGUSER="''${PGUSER:-gpx}"
              export PGPASSWORD="''${PGPASSWORD:-''${POSTGRES_PASSWORD:-gpx_local}}"
            '';
          };
        });
    };
}
