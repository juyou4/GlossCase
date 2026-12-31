use glosscase_core::{default_dir, run};
use serde_json::{json, Value};
use std::io::{self, BufRead, Write};

fn main() -> anyhow::Result<()> {
    let root = default_dir()?;
    let args: Vec<_> = std::env::args().skip(1).collect();
    let cmd = args.first().map(String::as_str).unwrap_or("help");
    if cmd == "rpc" {
        // Local pipe only. The desktop product never starts a listening HTTP server.
        for line in io::stdin().lock().lines() {
            let result = (|| -> anyhow::Result<Value> {
                let request: Value = serde_json::from_str(&line?)?;
                run(
                    &root,
                    request["op"].as_str().unwrap_or_default(),
                    &request["args"],
                )
            })();
            match result {
                Ok(value) => println!("{}", json!({"data":value})),
                Err(e) => println!("{}", json!({"error":format!("{e:#}")})),
            };
            io::stdout().flush()?;
        }
        return Ok(());
    }
    let res = match cmd {
        "extension" => glosscase_core::browser::setup::manage(
            &root,
            args.get(2).map(String::as_str).unwrap_or("chrome"),
            args.get(1).map(String::as_str).unwrap_or("status"),
        )?,
        "check-due" | "boot" => run(&root, cmd, &json!({}))?,
        "list" => run(
            &root,
            cmd,
            &json!({"view":args.get(1).map(String::as_str).unwrap_or("queue"),"search":args.get(2)}),
        )?,
        "get" => run(
            &root,
            cmd,
            &json!({"id":args.get(1).and_then(|s|s.parse::<i64>().ok())}),
        )?,
        "save" if args.len() > 1 => run(
            &root,
            "add",
            &json!({"source":"CLI","entries":[{"url":args[1],"title":args.get(2)}]}),
        )?,
        _ => {
            println!("GlossCase CLI\n  list [queue|star|updates|all|notes] [query]\n  save URL [title]\n  get ID\n  boot\n  check-due\n  extension [status|install|remove] [chrome|edge]\n  rpc (JSON lines on stdin)");
            return Ok(());
        }
    };
    println!("{res}");
    Ok(())
}
