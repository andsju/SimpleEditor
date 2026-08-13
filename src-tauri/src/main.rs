// Tauri 2-startpunkt — delegerar till lib.rs
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

fn main() {
    simple_editor_lib::run();
}
