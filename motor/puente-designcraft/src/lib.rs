//! Puente con el motor de DesignCraft: sesión, órdenes en JSON, dibujo de una página y PDF.
//! Se compila a WebAssembly dentro del espacio de trabajo de DesignCraft (ver README.md).
use std::cell::RefCell;

use designcraft_engine::Session;
use designcraft_render::{RenderOptions, Renderer};
use serde_json::{Value, json};
use wasm_bindgen::prelude::*;

thread_local! {
    static S: RefCell<Option<Session>> = RefCell::new(None);
    static R: RefCell<Option<Renderer>> = RefCell::new(None);
}

fn err<E: std::fmt::Display>(e: E) -> JsValue {
    JsValue::from_str(&e.to_string())
}

fn con_sesion<T>(f: impl FnOnce(&mut Session) -> Result<T, JsValue>) -> Result<T, JsValue> {
    S.with(|c| {
        let mut b = c.borrow_mut();
        let s = b.as_mut().ok_or_else(|| err("sin sesión"))?;
        f(s)
    })
}

/// Crea la sesión con el documento de muestra o con uno vacío. Devuelve el número de páginas.
#[wasm_bindgen]
pub fn iniciar(muestra: bool) -> Result<u32, JsValue> {
    let mut s = Session::new();
    s.execute(if muestra { "file.newSample" } else { "file.new" }, &json!({})).map_err(err)?;
    let n = s.doc().map_err(err)?.doc.page_count() as u32;
    S.with(|c| *c.borrow_mut() = Some(s));
    R.with(|c| *c.borrow_mut() = Some(Renderer::new()));
    Ok(n)
}

/// Ejecuta una orden del motor con parámetros en JSON y devuelve el resultado en JSON.
#[wasm_bindgen]
pub fn ejecutar(orden: &str, parametros: &str) -> Result<String, JsValue> {
    let p: Value = serde_json::from_str(parametros).map_err(err)?;
    con_sesion(|s| s.execute(orden, &p).map(|v| v.to_string()).map_err(err))
}

/// Añade `n` marcos de texto repartidos por la primera página.
#[wasm_bindgen]
pub fn cargar(n: u32) -> Result<u32, JsValue> {
    con_sesion(|s| {
        for i in 0..n {
            let x = 30.0 + f64::from((i * 37) % 480);
            let y = 30.0 + f64::from((i * 53) % 680);
            s.execute(
                "frame.create",
                &json!({"rect": [x, y, x + 90.0, y + 28.0], "content": "text", "text": "Agenda 2027 de prueba", "caret": false}),
            )
            .map_err(err)?;
        }
        Ok(n)
    })
}

/// Dibuja una página. Devuelve ancho y alto (4 bytes cada uno) seguidos de los píxeles RGBA.
#[wasm_bindgen]
pub fn pintar(pagina: u32, escala: f64) -> Result<Vec<u8>, JsValue> {
    con_sesion(|s| {
        let st = s.doc().map_err(err)?;
        R.with(|r| {
            let mut rb = r.borrow_mut();
            let rr = rb.as_mut().ok_or_else(|| err("sin dibujante"))?;
            let img = rr
                .render_page(&st.doc, &s.cache, pagina as usize, escala, false, &RenderOptions { paper: true, ..Default::default() })
                .ok_or_else(|| err("sin página"))?;
            let mut out = Vec::with_capacity(8 + img.pixels.len());
            out.extend_from_slice(&img.width.to_le_bytes());
            out.extend_from_slice(&img.height.to_le_bytes());
            out.extend_from_slice(&img.pixels);
            Ok(out)
        })
    })
}

/// Exporta el documento a PDF con las opciones por defecto.
#[wasm_bindgen]
pub fn pdf() -> Result<Vec<u8>, JsValue> {
    con_sesion(|s| {
        let st = s.doc().map_err(err)?;
        designcraft_pdf::export_pdf(&st.doc, &s.cache, &designcraft_pdf::PdfOptions::default()).map_err(err)
    })
}
