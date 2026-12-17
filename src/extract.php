<?php
require_once __DIR__ . '/../vendor/autoload.php';

const MIME_DOCX = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';

function detect_mime(string $path, string $originalName): string {
    $mime = (new finfo(FILEINFO_MIME_TYPE))->file($path);
    $ext = strtolower(pathinfo($originalName, PATHINFO_EXTENSION));
    if ($ext === 'docx' && in_array($mime, ['application/zip', 'application/octet-stream'], true)) {
        return MIME_DOCX;
    }
    return $mime;
}

function extract_docx(string $path): string {
    $zip = new ZipArchive();
    if ($zip->open($path) !== true) {
        throw new RuntimeException('docx_illisible');
    }
    $xml = $zip->getFromName('word/document.xml');
    $zip->close();
    if ($xml === false) {
        throw new RuntimeException('docx_illisible');
    }
    $xml = str_replace(['</w:p>', '<w:tab/>', '<w:br/>'], ["\n\n", "\t", "\n"], $xml);
    return trim(html_entity_decode(strip_tags($xml), ENT_QUOTES | ENT_XML1, 'UTF-8'));
}

function extract_text(string $path, string $mime): string {
    if ($mime === 'text/plain') {
        return mb_convert_encoding(file_get_contents($path), 'UTF-8', 'UTF-8, Windows-1252, ISO-8859-1');
    }
    if ($mime === 'application/pdf') {
        return (new \Smalot\PdfParser\Parser())->parseFile($path)->getText();
    }
    if ($mime === MIME_DOCX) {
        return extract_docx($path);
    }
    throw new RuntimeException('format_non_supporte');
}
