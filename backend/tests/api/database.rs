use std::{
    fs::{self, DirBuilder, File},
    os::unix::fs::DirBuilderExt,
    path::PathBuf,
    process::{Child, Command, Stdio},
    time::{Duration, Instant},
};

use sqlx::{
    PgPool,
    postgres::{PgConnectOptions, PgPoolOptions, PgSslMode},
};
use uuid::Uuid;

const USER: &str = "gpx_test";
const PORT: u16 = 5432;
const STARTUP_TIMEOUT: Duration = Duration::from_secs(10);

pub(super) struct TestDatabase {
    pub(super) pool: PgPool,
    _server: TestPostgres,
}

impl TestDatabase {
    pub(super) async fn start() -> Self {
        let mut server = TestPostgres::start();
        server.wait_for_socket().await;

        // The private socket path is the only connection target, regardless of the
        // application's DATABASE_URL or the PostgreSQL environment defaults.
        let options = PgConnectOptions::new_without_pgpass()
            .socket(&server.directory)
            .port(PORT)
            .username(USER)
            .database("postgres")
            .ssl_mode(PgSslMode::Disable);
        let pool = PgPoolOptions::new()
            .acquire_timeout(STARTUP_TIMEOUT)
            .connect_with(options)
            .await
            .expect("connect to the private test PostgreSQL socket");
        sqlx::migrate!("./migrations")
            .run(&pool)
            .await
            .expect("migrate the test database");

        Self {
            pool,
            _server: server,
        }
    }

    pub(super) async fn clear_data(&self) {
        sqlx::query(include_str!("fixtures/clear_data.sql"))
            .execute(&self.pool)
            .await
            .expect("clear data between PostgreSQL test cases");
    }
}

struct TestPostgres {
    directory: PathBuf,
    process: Option<Child>,
}

impl TestPostgres {
    fn start() -> Self {
        let directory = std::env::temp_dir().join(format!("gpx-{}", Uuid::new_v4().simple()));
        DirBuilder::new()
            .mode(0o700)
            .create(&directory)
            .expect("create a private PostgreSQL test directory");
        let mut server = Self {
            directory,
            process: None,
        };

        let data = server.directory.join("data");
        let init = Command::new("initdb")
            .args([
                "--username",
                USER,
                "--auth=trust",
                "--encoding=UTF8",
                "--locale=C",
                "-D",
            ])
            .arg(&data)
            .output()
            .expect("run initdb from the Nix development shell");
        assert!(
            init.status.success(),
            "test initdb failed: {}",
            String::from_utf8_lossy(&init.stderr)
        );

        let log = File::create(server.directory.join("postgres.log")).expect("open test log");
        let stderr = log.try_clone().expect("duplicate test log handle");
        server.process = Some(
            Command::new("postgres")
                .arg("-D")
                .arg(data)
                .args(["-h", "", "-p", &PORT.to_string(), "-k"])
                .arg(&server.directory)
                .args(["-c", "unix_socket_permissions=0700"])
                .stdin(Stdio::null())
                .stdout(log)
                .stderr(stderr)
                .spawn()
                .expect("start the private test PostgreSQL instance"),
        );
        server
    }

    async fn wait_for_socket(&mut self) {
        let socket = self.directory.join(format!(".s.PGSQL.{PORT}"));
        let started = Instant::now();
        while !socket.exists() {
            let exited = self
                .process
                .as_mut()
                .expect("test PostgreSQL was spawned")
                .try_wait()
                .expect("check test PostgreSQL status")
                .is_some();
            if exited || started.elapsed() >= STARTUP_TIMEOUT {
                let log = fs::read_to_string(self.directory.join("postgres.log"))
                    .unwrap_or_else(|error| error.to_string());
                panic!("test PostgreSQL did not create its socket: {log}");
            }

            tokio::time::sleep(Duration::from_millis(25)).await;
        }
    }
}

impl Drop for TestPostgres {
    fn drop(&mut self) {
        if let Some(process) = &mut self.process {
            if matches!(process.try_wait(), Ok(None)) {
                let _ = Command::new("pg_ctl")
                    .arg("-D")
                    .arg(self.directory.join("data"))
                    .args(["-w", "-t", "5", "-m", "fast", "stop"])
                    .output();
                let _ = process.kill();
            }
            let _ = process.wait();
        }

        if let Err(error) = fs::remove_dir_all(&self.directory) {
            eprintln!("could not remove the PostgreSQL test directory: {error}");
        }
    }
}
