mod commands;

use commands::fs::{
    create_directory, create_file, delete_path, read_dir_tree, read_text_file, rename_path,
    write_text_file,
};
use commands::terminal::{close_terminal, resize_terminal, spawn_terminal, write_terminal, TerminalManager};
use commands::sdk::{install_sdk, SdkManager};
use commands::mesh::{export_mesh, import_mesh, write_binary_file};
use commands::ai::{gemini_chat, has_gemini_key, list_gemini_models, save_gemini_key};

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .manage(TerminalManager::default())
        .manage(SdkManager::default())
        .plugin(tauri_plugin_dialog::init())
        .invoke_handler(tauri::generate_handler![
            read_dir_tree,
            read_text_file,
            write_text_file,
            create_file,
            create_directory,
            rename_path,
            delete_path,
            spawn_terminal,
            write_terminal,
            resize_terminal,
            close_terminal,
            install_sdk,
            import_mesh,
            export_mesh,
            write_binary_file,
            save_gemini_key,
            has_gemini_key,
            list_gemini_models,
            gemini_chat,
        ])
        .run(tauri::generate_context!())
        .expect("error while running the Studio application");
}
