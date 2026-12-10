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
}

#[tokio::main]
async fn main() -> ExitCode {
    server::log::init(std::io::stdout);
    match Cli::parse().command {
        Command::Serve { config } => server::serve::run(config.as_deref()).await,
        Command::Migrate { config } => server::migrate::run(config.as_deref()).await,
    }
}
