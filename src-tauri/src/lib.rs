use std::sync::{Arc, Mutex};
use tauri::State;

pub struct PreviewState {
    pub content: Arc<Mutex<String>>,
    pub port: u16,
}

// ── Tauri-kommandon ────────────────────────────────────────────────

#[tauri::command]
fn update_preview(content: String, state: State<PreviewState>) {
    *state.content.lock().unwrap() = content;
}

#[tauri::command]
fn get_preview_port(state: State<PreviewState>) -> u16 {
    state.port
}

#[tauri::command]
async fn open_file(app: tauri::AppHandle) -> Result<Option<(String, String)>, String> {
    use std::sync::mpsc;
    use tauri_plugin_dialog::{DialogExt, FilePath};

    let (tx, rx) = mpsc::channel();

    app.dialog()
        .file()
        .add_filter("HTML/CSS", &["html", "htm", "css"])
        .add_filter("Alla filer", &["*"])
        .pick_file(move |result| {
            let _ = tx.send(result);
        });

    let picked = rx.recv().map_err(|e| e.to_string())?;

    match picked {
        Some(FilePath::Path(path)) => {
            let path_str = path.to_string_lossy().to_string();
            let content = std::fs::read_to_string(&path).map_err(|e| e.to_string())?;
            Ok(Some((path_str, content)))
        }
        _ => Ok(None),
    }
}

#[tauri::command]
async fn save_file(path: String, content: String) -> Result<(), String> {
    std::fs::write(&path, content).map_err(|e| e.to_string())
}

#[tauri::command]
async fn save_file_as(app: tauri::AppHandle, content: String) -> Result<Option<String>, String> {
    use std::sync::mpsc;
    use tauri_plugin_dialog::{DialogExt, FilePath};

    let (tx, rx) = mpsc::channel();

    app.dialog()
        .file()
        .add_filter("HTML", &["html", "htm"])
        .add_filter("CSS", &["css"])
        .add_filter("Alla filer", &["*"])
        .save_file(move |result| {
            let _ = tx.send(result);
        });

    let picked = rx.recv().map_err(|e| e.to_string())?;

    match picked {
        Some(FilePath::Path(path)) => {
            std::fs::write(&path, content).map_err(|e| e.to_string())?;
            Ok(Some(path.to_string_lossy().to_string()))
        }
        _ => Ok(None),
    }
}

// ── HTTP-server för live-förhandsvisning ───────────────────────────

fn start_preview_server() -> (Arc<Mutex<String>>, u16) {
    use tiny_http::{Header, Response, Server};

    let content = Arc::new(Mutex::new(String::from(
        "<!DOCTYPE html><html><body><p style=\"font-family:sans-serif;color:#888;padding:20px\">Skriv HTML här för att se förhandsvisning.</p></body></html>",
    )));
    let content_clone = Arc::clone(&content);

    let server = Server::http("127.0.0.1:0").expect("Kunde inte starta HTTP-server");
    let port = server
        .server_addr()
        .to_ip()
        .expect("Kunde inte hämta adress")
        .port();

    std::thread::spawn(move || {
        for request in server.incoming_requests() {
            let html = content_clone.lock().unwrap().clone();
            let response = Response::from_string(html).with_header(
                Header::from_bytes(b"Content-Type", b"text/html; charset=utf-8").unwrap(),
            );
            let _ = request.respond(response);
        }
    });

    (content, port)
}

// ── App-startpunkt ─────────────────────────────────────────────────

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let (content, port) = start_preview_server();

    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .manage(PreviewState { content, port })
        .invoke_handler(tauri::generate_handler![
            update_preview,
            get_preview_port,
            open_file,
            save_file,
            save_file_as,
        ])
        .run(tauri::generate_context!())
        .expect("Fel vid start av applikationen");
}
