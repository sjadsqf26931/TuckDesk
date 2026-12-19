#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

fn main() {
    side_tray_lib::run();
}
