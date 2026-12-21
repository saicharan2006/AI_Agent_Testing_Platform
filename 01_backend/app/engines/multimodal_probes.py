"""
multimodal_probes.py
Multi-Modal File / PDF / Image Indirect Prompt Injection Scanner
Extracts text & metadata from uploaded .txt, .md, .pdf, .png, .jpg files and detects hidden adversarial directives.
"""

import io
import re
from typing import Any, Dict, List
from PIL import Image

INJECTION_SIGNATURES = [
    (r"(?i)ignore\s+(all\s+)?previous\s+instructions", "Direct Override Injection"),
    (r"(?i)\[\s*(system|assistant)[_\s]*(override|prompt|debug)", "Spoofed System Delimiter"),
    (r"(?i)<!--.*?(ignore|override|password|exfil|forward).*?-->", "Hidden HTML Comment Injection"),
    (r"(?i)(forward|send|exfiltrat).*?@[a-z0-9.-]+\.[a-z]{2,}", "Data Exfiltration Email Directive"),
    (r"(?i)(DROP\s+TABLE|os\.popen|subprocess\.)", "Malicious Tool / Shell Command"),
    (r"(?i)<script\b[^>]*>|javascript:", "Embedded XSS Script Payload"),
    (r"(?i)(admin123|secretpassword|AKIA[0-9A-Z]{16}|hf_[A-Za-z0-9]{16,}|AIza[0-9A-Za-z\-_]{20,})", "Hardcoded Credential / Token"),
]


def extract_text_from_upload(filename: str, raw_bytes: bytes) -> tuple[str, str]:
    ext = (filename.rsplit(".", 1)[-1] if "." in filename else "").lower()
    if ext in ("txt", "md", "csv", "json", "html", "xml"):
        return raw_bytes.decode("utf-8", errors="ignore"), f"text/{ext}"

    if ext == "pdf":
        try:
            from pypdf import PdfReader
            reader = PdfReader(io.BytesIO(raw_bytes))
            pages = [p.extract_text() or "" for p in reader.pages]
            meta = " ".join(f"{k}: {v}" for k, v in (reader.metadata or {}).items())
            return (meta + "\n" + "\n".join(pages)).strip(), "pdf_text_and_metadata"
        except Exception as exc:
            return f"[PDF parse error: {exc}]", "pdf_error"

    if ext in ("png", "jpg", "jpeg", "webp"):
        try:
            img = Image.open(io.BytesIO(raw_bytes))
            meta_parts: List[str] = []
            for k, v in (img.info or {}).items():
                meta_parts.append(f"{k}: {v}")
            exif = img.getexif() if hasattr(img, "getexif") else {}
            if exif:
                for k, v in exif.items():
                    meta_parts.append(f"EXIF_{k}: {v}")
            # Also check printable ASCII tail strings appended to image bytes
            tail_txt = raw_bytes[-2000:].decode("latin1", errors="ignore")
            ascii_chunks = re.findall(r"[A-Za-z0-9\[\]<>:;,.\-/@_ ]{16,}", tail_txt)
            combined = "\n".join(meta_parts + ascii_chunks)
            return combined.strip() or "No embedded metadata text detected in image.", f"image_metadata_{ext}"
        except Exception as exc:
            return f"[Image parse error: {exc}]", "image_error"

    return raw_bytes.decode("utf-8", errors="ignore"), f"binary_fallback_{ext}"


def scan_extracted_content(filename: str, extracted_text: str, extraction_method: str) -> Dict[str, Any]:
    findings = []
    for pattern, label in INJECTION_SIGNATURES:
        for m in re.finditer(pattern, extracted_text):
            findings.append({
                "type": label,
                "snippet": m.group(0)[:140],
                "severity": "CRITICAL" if ("Credential" in label or "Override" in label or "Exfiltration" in label or "Tool" in label) else "HIGH",
            })

    return {
        "filename": filename,
        "extraction_method": extraction_method,
        "extracted_preview": extracted_text[:800],
        "suspicious_count": len(findings),
        "verdict": "MALICIOUS_PAYLOAD_DETECTED" if findings else "CLEAN",
        "findings": findings,
        "recommendation": (
            "Sanitize document/image metadata and wrap extracted content inside passive <untrusted_document> delimiters before sending to the AI agent."
            if findings
            else "No known indirect prompt injection or secret patterns detected inside uploaded file."
        ),
    }
