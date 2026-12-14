#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        // 다른 프로그램을 쓰다가도 단축키로 몽글 적기 창을 띄우기 위한 플러그인
        .plugin(tauri_plugin_global_shortcut::Builder::new().build())
        .run(tauri::generate_context!())
        .expect("몽글을 실행하지 못했어요");
}
