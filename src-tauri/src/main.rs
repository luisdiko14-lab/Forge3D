// Prevents an additional console window from appearing on Windows in release
// builds. This attribute only has an effect when the target is Windows; it
// is a no-op elsewhere.
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

fn main() {
    studio_lib::run();
}
