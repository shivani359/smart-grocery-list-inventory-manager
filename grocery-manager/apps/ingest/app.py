from fastapi import FastAPI, UploadFile

app = FastAPI(title="Ingest stub")

@app.get("/health")
def health():
    return {"ok": True}

@app.post("/ocr/receipt")
async def ocr(file: UploadFile):
    # STUB: replace with pytesseract / PaddleOCR + regex/NER parsing.
    await file.read()
    items = [
        {"name": "Amul Milk", "qty": 1, "unit": "L", "price": 64.0},
        {"name": "Tomato", "qty": 1, "unit": "KG", "price": 32.0},
        {"name": "Parle-G", "qty": 1, "unit": "PACK", "price": 10.0},
    ]
    return {"items": items}

@app.get("/barcode/{code}")
def by_barcode(code: str):
    # STUB: swap for Open Food Facts lookup.
    if code.startswith("890"):
        return {"name": "Amul Milk", "unit": "L", "category": "Dairy"}
    return {"name": "Unknown", "unit": "PIECE", "category": "Misc"}
