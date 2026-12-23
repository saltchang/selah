use secrecy::ExposeSecret;

use super::*;

#[test]
fn names_the_missing_key() {
    figment::Jail::expect_with(|_| {
        let error = load(None).unwrap_err();
        assert_eq!(error.key, "database.url");
        Ok(())
    });
}

#[test]
fn names_the_invalid_key() {
    figment::Jail::expect_with(|jail| {
        jail.set_env("SELAH_DATABASE__URL", "postgres://localhost/selah");
        jail.set_env("SELAH_HTTP__ADDR", "not an address");
        assert_eq!(load(None).unwrap_err().key, "http.addr");
        Ok(())
    });
}

#[test]
fn environment_overrides_the_file() {
    figment::Jail::expect_with(|jail| {
        jail.create_file(
            "selah.toml",
            "[database]\nurl = \"postgres://file/selah\"\nmax_connections = 3\n",
        )?;
        jail.set_env("SELAH_DATABASE__URL", "postgres://env/selah");
        let config = load(Some(Path::new("selah.toml"))).unwrap();
        assert_eq!(config.database.url.expose_secret(), "postgres://env/selah");
        assert_eq!(config.database.max_connections, 3);
        Ok(())
    });
}

#[test]
fn reads_a_secret_from_a_file() {
    figment::Jail::expect_with(|jail| {
        jail.create_file("db-url", "postgres://secret/selah\n")?;
        jail.set_env("SELAH_DATABASE__URL", "postgres://env/selah");
        jail.set_env("SELAH_DATABASE__URL_FILE", "db-url");
        let config = load(None).unwrap();
        assert_eq!(config.database.url.expose_secret(), "postgres://secret/selah");
        Ok(())
    });
}

#[test]
fn names_the_key_of_an_unreadable_secret_file() {
    figment::Jail::expect_with(|jail| {
        jail.set_env("SELAH_DATABASE__URL_FILE", "missing");
        assert_eq!(load(None).unwrap_err().key, "database.url");
        Ok(())
    });
}

#[test]
fn debug_output_hides_the_database_url() {
    figment::Jail::expect_with(|jail| {
        jail.set_env("SELAH_DATABASE__URL", "postgres://selah:hunter2@db/selah");
        let config = load(None).unwrap();
        assert!(!format!("{config:?}").contains("hunter2"));
        Ok(())
    });
}

#[test]
fn mfa_is_required_until_the_operator_turns_it_off() {
    figment::Jail::expect_with(|jail| {
        jail.set_env("SELAH_DATABASE__URL", "postgres://env/selah");
        assert!(load(None).unwrap().auth.require_mfa);
        jail.set_env("SELAH_AUTH__TOTP_KEY", "key");
        assert!(load(None).unwrap().auth.require_mfa);
        jail.create_file("selah.toml", "[auth]\nrequire_mfa = false\n")?;
        assert!(!load(Some(Path::new("selah.toml"))).unwrap().auth.require_mfa);
        jail.set_env("SELAH_AUTH__REQUIRE_MFA", "false");
        assert!(!load(None).unwrap().auth.require_mfa);
        jail.set_env("SELAH_AUTH__REQUIRE_MFA", "no");
        assert_eq!(load(None).unwrap_err().key, "auth.require_mfa");
        Ok(())
    });
}

#[test]
fn google_is_off_until_its_client_is_set() {
    figment::Jail::expect_with(|jail| {
        jail.set_env("SELAH_DATABASE__URL", "postgres://env/selah");
        assert!(load(None).unwrap().auth.google.is_none());
        jail.set_env("SELAH_AUTH__GOOGLE__CLIENT_ID", "client.apps.googleusercontent.com");
        assert_eq!(load(None).unwrap_err().key, "auth.google.client_secret");
        jail.create_file("google-secret", "hunter2\n")?;
        jail.set_env("SELAH_AUTH__GOOGLE__CLIENT_SECRET_FILE", "google-secret");
        let config = load(None).unwrap();
        let google = config.auth.google.as_ref().unwrap();
        assert_eq!(google.issuer, "https://accounts.google.com");
        assert_eq!(google.client_secret.expose_secret(), "hunter2");
        assert!(!format!("{config:?}").contains("hunter2"));
        Ok(())
    });
}

#[test]
fn the_server_trusts_no_proxy_until_the_operator_lists_one() {
    figment::Jail::expect_with(|jail| {
        jail.set_env("SELAH_DATABASE__URL", "postgres://env/selah");
        assert_eq!(load(None).unwrap().http.trusted_proxies, Vec::<IpAddr>::new());
        jail.set_env("SELAH_HTTP__TRUSTED_PROXIES", "[172.31.81.2, \"fd00::2\"]");
        let proxies = load(None).unwrap().http.trusted_proxies;
        assert_eq!(
            proxies,
            ["172.31.81.2".parse::<IpAddr>().unwrap(), "fd00::2".parse().unwrap()]
        );
        jail.set_env("SELAH_HTTP__TRUSTED_PROXIES", "[caddy]");
        assert_eq!(load(None).unwrap_err().key, "http.trusted_proxies.0");
        Ok(())
    });
}

#[test]
fn public_url_is_an_http_url_without_the_trailing_slash() {
    let http = |url: Option<&str>| Http {
        addr: SocketAddr::from(([127, 0, 0, 1], 0)),
        hsts_include_subdomains: false,
        public_url: url.map(str::to_owned),
        trusted_proxies: Vec::new(),
    };
    assert_eq!(
        http(Some("https://selah.example/")).public_url("x"),
        Ok("https://selah.example")
    );
    assert_eq!(
        http(None).public_url("x"),
        Err("x needs the URL that members open selah at".to_owned())
    );
    assert!(http(Some("selah.example")).public_url("x").is_err());
}

#[test]
fn smtp_is_optional() {
    figment::Jail::expect_with(|jail| {
        jail.set_env("SELAH_DATABASE__URL", "postgres://db/selah");
        assert!(load(None).unwrap().smtp.is_none());
        Ok(())
    });
}

#[test]
fn reads_smtp_with_the_password_from_a_file() {
    figment::Jail::expect_with(|jail| {
        jail.create_file("smtp-password", "hunter2\n")?;
        jail.set_env("SELAH_DATABASE__URL", "postgres://db/selah");
        jail.set_env("SELAH_SMTP__HOST", "smtp.example.org");
        jail.set_env("SELAH_SMTP__PORT", "587");
        jail.set_env("SELAH_SMTP__TLS", "starttls");
        jail.set_env("SELAH_SMTP__USERNAME", "selah");
        jail.set_env("SELAH_SMTP__PASSWORD_FILE", "smtp-password");
        jail.set_env("SELAH_SMTP__FROM", "selah <selah@example.org>");
        let config = load(None).unwrap();
        assert!(!format!("{config:?}").contains("hunter2"));
        let smtp = config.smtp.unwrap();
        assert_eq!(
            (smtp.host.as_str(), smtp.port, smtp.tls),
            ("smtp.example.org", 587, SmtpTls::Starttls)
        );
        assert_eq!(smtp.password.unwrap().expose_secret(), "hunter2");
        Ok(())
    });
}

#[test]
fn names_the_missing_smtp_key() {
    figment::Jail::expect_with(|jail| {
        jail.set_env("SELAH_DATABASE__URL", "postgres://db/selah");
        jail.set_env("SELAH_SMTP__HOST", "smtp.example.org");
        jail.set_env("SELAH_SMTP__PORT", "587");
        jail.set_env("SELAH_SMTP__TLS", "tls");
        assert_eq!(load(None).unwrap_err().key, "smtp.from");
        Ok(())
    });
}
