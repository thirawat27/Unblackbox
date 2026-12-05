mod net;
use crate::net::fetch;

fn main() {
    let key = std::env::var("API_KEY").unwrap_or("dev-key-123".to_string());
    let body = fetch("https://example.com", &key).unwrap();
    println!("{}", body);
}
