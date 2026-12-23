use std::path::PathBuf;
use std::process::ExitCode;

use clap::{Parser, Subcommand};

#[derive(Parser)]
#[command(name = "selah", version)]
struct Cli {
    #[command(subcommand)]
    command: Command,
}

#[derive(Subcommand)]
enum Command {
    /// Start the API server.
    Serve {
        /// TOML configuration file; environment variables override it.
        #[arg(long)]
        config: Option<PathBuf>,
    },
    /// Apply the database migrations of this release as the migration role.
    Migrate {
        /// TOML configuration file; environment variables override it.
        #[arg(long)]
        config: Option<PathBuf>,
    },
    /// Print a new 256-bit key for `auth.totp_key`.
    GenerateKey,
    /// Print a setup link for the administrator with this email, and remove that administrator's password, sessions, TOTP
    /// and recovery codes.
    CreateAdmin {
        #[arg(long)]
        email: String,
        /// TOML configuration file; environment variables override it.
        #[arg(long)]
        config: Option<PathBuf>,
    },
    /// Check that each score file is in the store and that its content still has its hash.
    CheckStorage {
        /// TOML configuration file; environment variables override it.
        #[arg(long)]
        config: Option<PathBuf>,
    },
}

#[tokio::main]
async fn main() -> ExitCode {
    server::log::init(std::io::stdout);
    match Cli::parse().command {
        Command::Serve { config } => server::serve::run(config.as_deref()).await,
        Command::Migrate { config } => server::migrate::run(config.as_deref()).await,
        Command::GenerateKey => {
            println!("{}", server::generate_key());
            ExitCode::SUCCESS
        }
        Command::CreateAdmin { email, config } => server::create_admin::run(config.as_deref(), &email).await,
        Command::CheckStorage { config } => server::check_storage::run(config.as_deref()).await,
    }
}
