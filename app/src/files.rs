//! Reads the words in a file the user dropped, with what Windows already has. The file itself is never changed.
use crate::{desk, get};
use std::{path::Path, process::Stdio};
use windows::{
    Data::Pdf::PdfDocument,
    Graphics::Imaging::BitmapDecoder,
    Storage::{StorageFile, Streams::InMemoryRandomAccessStream},
    core::{HSTRING, Result as Win},
};

const PLAIN: [&str; 24] = ["txt", "md", "csv", "log", "json", "xml", "html", "yml", "yaml", "toml", "ini", "py", "js", "ts", "jsx", "tsx", "rs", "java", "c", "cpp", "h", "cs", "go", "sql"];
const PICTURES: [&str; 8] = ["png", "jpg", "jpeg", "bmp", "gif", "tif", "tiff", "webp"];
const PAGES: u32 = 20;

/// Every page is drawn and then read, so scanned pages work too.
fn pdf(file: &str) -> Win<(String, bool)> {
    let doc = PdfDocument::LoadFromFileAsync(&StorageFile::GetFileFromPathAsync(&HSTRING::from(file))?.join()?)?.join()?;
    let (all, mut text) = (doc.PageCount()?, String::new());
    for n in 0..all.min(PAGES) {
        let (page, stream) = (doc.GetPage(n)?, InMemoryRandomAccessStream::new()?);
        let options = windows::Data::Pdf::PdfPageRenderOptions::new()?;
        // Wide enough for small print, and below the largest picture Windows can read.
        options.SetDestinationWidth(1700)?;
        page.RenderWithOptionsToStreamAsync(&stream, &options)?.join()?;
        text.push_str(&desk::read(&BitmapDecoder::CreateAsync(&stream)?.join()?.GetSoftwareBitmapAsync()?.join()?)?);
        text.push_str("\n\n");
    }
    Ok((text, all > PAGES))
}

/// Word and PowerPoint files are zip files with the words in XML.
fn office(file: &str, parts: &[&str]) -> Option<String> {
    let out = get::system("tar.exe").arg("-xOf").arg(file).args(parts).stdout(Stdio::piped()).output().ok()?;
    let xml = String::from_utf8_lossy(&out.stdout).into_owned();
    (!xml.is_empty()).then(|| words(&xml))
}

fn words(xml: &str) -> String {
    let (mut out, mut rest) = (String::new(), xml);
    while let Some(at) = rest.find('<') {
        out.push_str(&rest[..at]);
        let end = rest[at..].find('>').map_or(rest.len(), |e| at + e + 1);
        let tag = &rest[at..end];
        if tag.starts_with("</w:p>") || tag.starts_with("</a:p>") {
            out.push('\n');
        } else if tag.starts_with("<w:tab") || tag.starts_with("</w:tc>") {
            out.push('\t');
        }
        rest = &rest[end..];
    }
    out.push_str(rest);
    out.replace("&lt;", "<").replace("&gt;", ">").replace("&quot;", "\"").replace("&apos;", "'").replace("&amp;", "&")
}

/// The words, and whether there was more than Buddy read.
pub fn text(file: &str) -> Result<(String, bool), String> {
    let path = Path::new(file);
    let kind = path.extension().map(|e| e.to_string_lossy().to_lowercase()).unwrap_or_default();
    let size = std::fs::metadata(path).map_err(|_| "That file isn't there any more.")?.len();
    if size > 80 << 20 {
        return Err("That file is too big for this.".into());
    }
    let (text, more) = match kind.as_str() {
        "pdf" => pdf(file).map_err(|_| "Buddy can't open that PDF. It may have a password.")?,
        "docx" => (office(file, &["word/document.xml"]).ok_or("Buddy can't read that Word file.")?, false),
        "pptx" => (office(file, &["ppt/slides/slide*.xml"]).ok_or("Buddy can't read that presentation.")?, false),
        k if PICTURES.contains(&k) => (desk::read_file(file).map_err(|e| e.message())?, false),
        k if PLAIN.contains(&k) && size < 5 << 20 => (String::from_utf8_lossy(&std::fs::read(path).map_err(|e| e.to_string())?).into_owned(), false),
        _ => return Err("Buddy can read text, PDF, Word, PowerPoint and picture files.".into()),
    };
    if text.trim().chars().count() < 20 { Err("There are hardly any words in that file.".into()) } else { Ok((text, more)) }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn takes_words_out_of_xml() {
        assert_eq!(words("<w:p><w:r><w:t>Tom &amp; Ann</w:t></w:r></w:p><w:p><w:t>&lt;b&gt; two</w:t></w:p>"), "Tom & Ann\n<b> two\n");
    }

    #[test]
    fn refuses_what_it_can_not_read() {
        assert!(text("C:\\Windows\\explorer.exe").is_err() && text("C:\\nope.txt").is_err());
    }
}
