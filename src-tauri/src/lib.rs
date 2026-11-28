mod commands;

use commands::fs::{
    create_directory, create_file, delete_path, read_dir_tree, read_text_file, rename_path,
    write_text_file,
};

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .invoke_handler(tauri::generate_handler![
            read_dir_tree,
            read_text_file,
            write_text_file,
            create_file,
            create_directory,
            rename_path,
            delete_path,
        ])
        .run(tauri::generate_context!())
        .expect("error while running the Studio application");
}
