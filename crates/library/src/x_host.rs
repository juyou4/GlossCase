use glosscase_core::{browser, default_dir};

fn main() -> anyhow::Result<()> {
    let origin = std::env::args().nth(1).unwrap_or_default();
    browser::serve(
        &default_dir()?,
        &origin,
        std::io::stdin().lock(),
        std::io::stdout().lock(),
    )
}
