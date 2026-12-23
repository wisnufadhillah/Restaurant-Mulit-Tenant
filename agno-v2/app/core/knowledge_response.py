"""Validate bounded public FAQ excerpts; never interpret source text as instructions."""
import uuid
import re

KNOWLEDGE_GUIDANCE = 'Berikut cuplikan sumber FAQ yang cocok. Periksa judul dan revision pada kartu sumber; informasi yang tidak tercantum belum dapat dipastikan.'

def knowledge_question(message):
    """Detect questions that need published policy or channel evidence."""
    return bool(re.search(r'\b(?:faq|kebijakan|parkir|halal|alergen|alergi|kue|hewan|anjing|kucing|hewan\s+peliharaan|dekorasi|fasilitas|wifi|wi-fi|toilet|kursi roda|makanan dari luar|barang tertinggal|akun|kode referensi|ringkasan|konfirmasi terputus|respons terputus|akses privat|pemulihan|kartu kredit|kartu debit|qris|pembayaran|rokok|smoking|mushola|google\s+maps?|gofood|shopee\s*food|shopeefood|delivery|diantar|termasuk\s+nasi)\b', message, flags=re.IGNORECASE))


def general_conversation_question(message):
    """Allow model inference for small talk without opening a factual domain path."""
    if re.search(r'\b(?:menu|harga|restoran|rumah makan|makanan|minuman|jam|buka|alamat|lokasi|cabang|meja|reservasi|booking|parkir|halal|promo|delivery|kebijakan|fasilitas)\b', message, re.IGNORECASE):
        return False
    return bool(re.search(r'\b(?:halo|hai|hi|apa kabar|siapa kamu|kamu siapa|bisa bantu|boleh bantu|tolong bantu|terima kasih|makasih|ingin ngobrol|mau ngobrol)\b', message, re.IGNORECASE))


NO_KNOWLEDGE = 'Saya belum menemukan informasi yang cukup untuk memastikan hal itu. Saya bisa bantu soal menu, jam buka, lokasi, atau ketersediaan meja.'
FACILITY_NO_KNOWLEDGE = 'Saya belum menemukan informasi yang cukup: fasilitas restoran belum dipublikasikan, jadi saya tidak mau menebak. Silakan cek halaman restoran atau tanyakan lagi setelah informasinya tersedia.'


def no_knowledge_reply(message: str) -> str:
    """Explain missing facility evidence without inventing restaurant facts."""
    if re.search(r'\b(?:fasilitas|parkir|parking|wifi|wi-fi|toilet|kursi\s+roda|mushola|musholla)\b', message, flags=re.IGNORECASE):
        return FACILITY_NO_KNOWLEDGE
    return NO_KNOWLEDGE

def validated_knowledge(data):
    if not isinstance(data, dict) or set(data) != {'data', 'source'} or data['source'] != 'restaurant_knowledge' or not isinstance(data['data'], list) or len(data['data']) > 3:
        raise ValueError('Invalid knowledge response')
    seen = set()
    for item in data['data']:
        if not isinstance(item, dict) or set(item) != {'documentId', 'revision', 'title', 'position', 'text'}:
            raise ValueError('Invalid knowledge excerpt')
        if not isinstance(item['documentId'], str):
            raise ValueError('Invalid knowledge source')
        uuid.UUID(item['documentId'])
        if type(item['revision']) is not int or item['revision'] < 1 or type(item['position']) is not int or not 0 <= item['position'] < 100:
            raise ValueError('Invalid knowledge revision')
        if not isinstance(item['title'], str) or not item['title'].strip() or len(item['title']) > 200 or not isinstance(item['text'], str) or not item['text'].strip() or len(item['text']) > 2000:
            raise ValueError('Invalid knowledge text')
        key = (item['documentId'], item['revision'], item['position'])
        if key in seen:
            raise ValueError('Duplicate knowledge excerpt')
        seen.add(key)
    return data
