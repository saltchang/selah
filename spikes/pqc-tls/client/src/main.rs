//! Connects to a TLS server with the rustls defaults that selah's API server uses for
//! outbound connections (SMTP, S3, PostgreSQL), and prints the negotiated key exchange group.
use std::io::{BufReader, Write};
use std::net::TcpStream;
use std::sync::Arc;

fn main() {
    let args: Vec<String> = std::env::args().collect();
    let (addr, name, ca) = (&args[1], args[2].clone(), &args[3]);

    let mut roots = rustls::RootCertStore::empty();
    let mut pem = BufReader::new(std::fs::File::open(ca).expect("open CA file"));
    for cert in rustls_pemfile::certs(&mut pem) {
        roots.add(cert.expect("read CA certificate")).expect("add CA certificate");
    }
    let config = rustls::ClientConfig::builder()
        .with_root_certificates(roots)
        .with_no_client_auth();

    let server_name = rustls::pki_types::ServerName::try_from(name).expect("server name");
    let mut conn = rustls::ClientConnection::new(Arc::new(config), server_name).expect("client");
    let mut sock = TcpStream::connect(addr).expect("connect");
    let mut tls = rustls::Stream::new(&mut conn, &mut sock);
    tls.write_all(b"GET / HTTP/1.1\r\nHost: localhost\r\nConnection: close\r\n\r\n")
        .expect("handshake and write");

    let group = conn.negotiated_key_exchange_group().expect("negotiated group");
    println!("rustls negotiated group: {:?}", group.name());
    assert_eq!(group.name(), rustls::NamedGroup::X25519MLKEM768);
}
