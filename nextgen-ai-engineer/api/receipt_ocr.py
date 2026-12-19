"""Receipt image extraction using Gemini Vision API (google-genai)."""

import os
from typing import Optional

from pydantic import BaseModel, Field

from api.schemas import QualityInfo, ReceiptInfo

DEFAULT_GEMINI_MODEL = "gemini-3.1-flash-lite"
DEFAULT_TIMEOUT_SECONDS = 25
# Total attempts (first try + retries) for temporary server errors such as 503 "high demand".
RETRY_ATTEMPTS = 3
RETRY_STATUS_CODES = [500, 502, 503, 504]

EXTRACTION_PROMPT = """
Kamu adalah sistem pembaca struk pembelian grosir/toko untuk aplikasi POS warung.
Analisis gambar yang diberikan dan ekstrak data secara akurat ke dalam format JSON.

Aturan ketat:
1. Jika gambar bukan struk/nota pembelian (misalnya selfie, pemandangan, barang tanpa struk), set is_receipt = false.
2. Jika foto terlalu buram, gelap, atau terpotong parah sehingga item tidak bisa dibaca dengan layak, set is_unreadable = true.
3. JANGAN MENEBAK. Jika nama barang atau jumlah (quantity) tidak terbaca jelas, isi null.
4. Kirim jumlah apa adanya sesuai yang tertulis di struk (misal "2 DUS" -> quantity: 2, unit: "DUS").
5. Satu baris barang di struk = satu elemen items. JANGAN masukkan baris subtotal, total, diskon, tunai, kembalian, atau pajak ke dalam items.
6. receipt_date harus berformat YYYY-MM-DD jika terbaca, atau null jika tidak terbaca.
7. confidence untuk setiap item bernilai 0.0 sampai 1.0 sesuai tingkat kejelasan pembacaan baris tersebut.
8. Set quality.is_cropped = true jika ada bagian struk yang terpotong oleh tepi foto, misalnya: teks terpotong di tepi kiri/kanan,
   satuan atau harga terpotong (contoh "24 s" atau "20 b"), nama toko di atas terpotong, atau bagian bawah (TOTAL) tidak terlihat.
   Jelaskan bagian yang terpotong di quality.notes.
9. Salin satuan persis seperti tertulis. Jika satuan terpotong atau tidak ada, jangan melengkapinya sendiri.
""".strip()


class ExtractedReceiptItem(BaseModel):
    line_no: int
    raw_text: Optional[str] = None
    name: Optional[str] = None
    quantity: Optional[float] = None
    unit: Optional[str] = None
    confidence: Optional[float] = Field(default=None, ge=0.0, le=1.0)


class ReceiptExtractionResult(BaseModel):
    is_receipt: bool = True
    is_unreadable: bool = False
    failure_reason: Optional[str] = None
    receipt: ReceiptInfo = Field(default_factory=ReceiptInfo)
    quality: QualityInfo = Field(default_factory=QualityInfo)
    items: list[ExtractedReceiptItem] = Field(default_factory=list)


class AIServiceUnavailableError(RuntimeError):
    """Raised when the generative AI service is unconfigured or fails."""


class AIServiceTimeoutError(AIServiceUnavailableError):
    """Raised when the generative AI service does not respond in time."""


class AIServiceQuotaError(AIServiceUnavailableError):
    """Raised when the generative AI service quota / rate limit is exceeded (HTTP 429)."""


def _timeout_seconds() -> float:
    try:
        return float(os.getenv("GEMINI_TIMEOUT_SECONDS", DEFAULT_TIMEOUT_SECONDS))
    except ValueError:
        return float(DEFAULT_TIMEOUT_SECONDS)


def extract_receipt_with_gemini(
    image_bytes: bytes,
    mime_type: str,
    model_name: Optional[str] = None,
) -> tuple[ReceiptExtractionResult, str]:
    """Call Gemini Vision API to extract structured receipt data."""
    api_key = os.getenv("GEMINI_API_KEY", "").strip()
    if not api_key:
        raise AIServiceUnavailableError("GEMINI_API_KEY belum dikonfigurasi pada server AI.")

    selected_model = (model_name or os.getenv("GEMINI_MODEL") or DEFAULT_GEMINI_MODEL).strip()

    try:
        import httpx
        from google import genai
        from google.genai import errors, types
    except ImportError as exc:
        raise AIServiceUnavailableError("Paket google-genai belum terpasang di server AI.") from exc

    try:
        client = genai.Client(
            api_key=api_key,
            # HttpOptions.timeout is in milliseconds.
            http_options=types.HttpOptions(
                timeout=int(_timeout_seconds() * 1000),
                retry_options=types.HttpRetryOptions(
                    attempts=RETRY_ATTEMPTS,
                    initial_delay=1.0,
                    max_delay=4.0,
                    http_status_codes=RETRY_STATUS_CODES,
                ),
            ),
        )
        response = client.models.generate_content(
            model=selected_model,
            contents=[
                types.Part.from_bytes(data=image_bytes, mime_type=mime_type),
                EXTRACTION_PROMPT,
            ],
            config=types.GenerateContentConfig(
                response_mime_type="application/json",
                response_schema=ReceiptExtractionResult,
                temperature=0.1,
            ),
        )
        parsed = ReceiptExtractionResult.model_validate_json(response.text)
        return parsed, selected_model
    except errors.APIError as exc:
        if getattr(exc, "code", None) == 429:
            raise AIServiceQuotaError(
                "Kuota layanan AI sedang habis. Coba lagi beberapa saat atau tambah stok manual."
            ) from exc
        raise AIServiceUnavailableError(f"Layanan AI gagal memproses gambar: {exc}") from exc
    except httpx.TimeoutException as exc:
        raise AIServiceTimeoutError(
            "Layanan AI terlalu lama merespons. Coba lagi atau tambah stok manual."
        ) from exc
    except Exception as exc:
        raise AIServiceUnavailableError(f"Layanan AI gagal memproses gambar: {exc}") from exc
