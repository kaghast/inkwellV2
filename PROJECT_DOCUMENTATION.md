# 🖋️ Inkwell V2 — Kapsamlı Proje Dokümantasyonu

Bu belge, **Inkwell V2** projesinin başlangıcından bugüne kadar gerçekleştirilen tüm geliştirme adımlarını, sistemin teknolojik altyapısını, veritabanı mimarisini, özel motorlarını ve veri modellerini ayrıntılı olarak içermektedir.

---

## 📑 İçindekiler
1. [Proje Özeti ve Vizyon](#1-proje-özeti-ve-vizyon)
2. [Teknolojik Altyapı ve Sistem Mimarisi](#2-teknolojik-altyapı-ve-sistem-mimarisi)
3. [Veritabanı Mimarisi ve Veri Modeli](#3-veritabanı-mimarisi-ve-veri-modeli)
4. [Özel Motorlar ve Bileşen Mimarisi](#4-özel-motorlar-ve-bileşen-mimarisi)
5. [Gün Gün Kronolojik Geliştirme Günlüğü](#5-gün-gün-kronolojik-geliştirme-günlüğü)
6. [Dağıtım ve DevOps Yapılandırması](#6-dağıtım-ve-devops-yapılandırması)

---

## 1. Proje Özeti ve Vizyon

**Inkwell V2**, modern bilgi yönetimi, zihin haritalama, görsel çizim, hiyerarşik taslak çıkarma ve lokasyon bazlı not tutma ihtiyaçlarını tek bir çatıda birleştiren **Next-Generation Personal Knowledge Management (PKM)** platformudur.

### Temel Yetenekler:
- **4'ü 1 Arada Not Motoru:** Zengin Markdown metin, Excalidraw benzeri serbest vektörel çizim tuvali, sürükle-bırak hiyerarşik taslak (Outline) üreticisi ve etkileşimli **Zihin Haritası (Mindmap)** motoru.
- **İki Yönlü Bağlantılar & Bilgi Ağı:** `[[Not Adı]]` sözdizimi ile notlar arası çift yönlü wikilink bağlantıları, referans listeleri, otomatik ilişkili not/kart oluşturucu ve 2D/3D Etkileşimli Ağ Grafiği (Graph View).
- **Zaman Çizelgesi & Haftalık Izgara (Timeline):** ±3 aylık periyotta haftalık satırlar, ISO hafta numaraları, gün bazlı not renklendirmesi/sayaçları ve sürükle-bırakla yeniden sıralanabilir pinli notlar sağ paneli.
- **Akıllı HTML-Markdown Yapıştırma Motoru:** Webden veya panodan kopyalanan HTML içeriklerini, bağlantılarını ve biçimlendirmelerini anında temiz Markdown'a çeviren akıllı yapıştırıcı.
- **Kanban & Görev Yönetimi:** Not tipleriyle entegre, dinamik kolonlu görsel iş akış panosu ve çift tıklamayla doğrudan düzenleme desteği.
- **Akıllı Harita & Canlı Konum:** Tek harita sağlayıcısı (Google Haritalar), GPS otomatik konum tespiti ve Google Geocoding destekli küresel canlı arama & otomatik mekan adı tamamlama.
- **Gelişmiş Organizasyon:** Sola sabit modern menubar, "+ Yeni Not Ekle" hızlı erişimi ve çoklu sekmede (Etiketler, Kişiler, Konumlar, Sticker/Emoji, Cümle/Kalıplar) sürükle-bırak destekli hiyerarşik klasör/grup yönetimi.
- **Not Bölme ve Birleştirme:** Kart ve detay sayfasındaki üç nokta menüsünden "Notu Böl" ile satır satır kesim; editördeki Notu Birleştir (Merge Note) bloğu ile zengin metadata aktarımıyla not birleştirme.
- **Yapay Zeka ve Vektör Arama:** Google Gemini'nin 768 boyutlu metin embedding'leri ile anlamsal arama ve otomatik özetleme. Vektörler metin olarak saklanır ve sunucuda karşılaştırılır; pgvector henüz kullanılmıyor.

---

## 2. Teknolojik Altyapı ve Sistem Mimarisi

```mermaid
graph TD
    Client["İstemci (React 18 + TypeScript + Vite)"] -->|REST API & JSON| Server["Sunucu (Node.js + Express + TSX)"]
    Server -->|Drizzle ORM| DB[("PostgreSQL / PGlite (pgvector)")]
    Server -->|Google GenAI SDK| Gemini["Google Gemini AI API"]
    Client -->|Maps SDK / Tiles| Maps["Google Maps"]
    Client -->|Auth State| Firebase["Firebase / Google OAuth"]
    Server -->|Local File System| Disk["Kalıcı Disk Depolama (/data/uploads)"]
```

### 2.1. Frontend Mimarisi
- **Çekirdek:** React 18, TypeScript, Vite.
- **Stil & Tasarım:** Tailwind CSS, Tailwind Animate, PostCSS.
- **Bileşen Kütüphanesi:** Radix UI Primitives (Dialog, Dropdown, Tabs, Popover, Progress, Checkbox, Sheet, Tooltip vb.).
- **İkonografi:** Lucide React.
- **Yönlendirme & Durum:** React Router v6, React Context API (`FilterContext`, `AuthContext`), SWR & React Hook Form.
- **Markdown İşleme:** `react-markdown`, `remark-gfm` (Tablolar, checklist'ler, otomatik URL algılama ve kelime kaydırma koruması).
- **Görselleştirme & Zihin Haritası:** SVG Bézier Curve Mindmap Engine, Recharts, Force-directed 2D Canvas Graph Engine.
- **Harita Motoru:** `@vis.gl/react-google-maps` ve Google Geocoding API.

### 2.2. Backend Mimarisi
- **Çalışma Ortamı:** Node.js, `tsx` (TypeScript Execution Engine).
- **Web Çerçevesi:** Express.js (REST API, CORS, Cookie Parser, JSON Middleware).
- **Veritabanı Katmanı:** Drizzle ORM (Tip güvenli SQL sorguları, şema yönetimi, migrasyonlar).
- **Veritabanı Motoru:** 
  - *Üretim Ortamı:* PostgreSQL 16+ (`pg` sürücüsü, pgvector eklentisi).
  - *Yerel / Fallback Ortamı:* `@electric-sql/pglite` (WebAssembly & in-memory/embedded PostgreSQL).
- **Dosya Depolama:** `multer` ile çok parçalı yüklemeler, veritabanında Base64 yedekleme ve disk üzerinde `/data/uploads` kalıcı birim eşlemesi.
- **Kimlik Doğrulama:** JWT (JSON Web Tokens), `bcryptjs`, Google OAuth 2.0.

---

## 3. Veritabanı Mimarisi ve Veri Modeli

Inkwell V2, ilişkisel bütünlüğü ve performansı ön planda tutan PostgreSQL tabanlı bir şema kullanır. Drizzle ORM ile tanımlanmış şema yapısı aşağıda özetlenmiştir:

### 3.1. Varlık İlişki Diyagramı (ER Diagram)

```mermaid
erDiagram
    USERS ||--o{ NOTES : owns
    USERS ||--o{ NOTE_TYPES : defines
    USERS ||--o{ ITEM_GROUPS : manages
    USERS ||--o{ TAGS : creates
    USERS ||--o{ PEOPLE : creates
    USERS ||--o{ LOCATIONS : creates
    USERS ||--o{ KANBAN_COLUMNS : defines
    USERS ||--o{ REMINDERS : schedules
    USERS ||--o{ FILES : uploads

    ITEM_GROUPS ||--o{ TAGS : groups
    ITEM_GROUPS ||--o{ PEOPLE : groups
    ITEM_GROUPS ||--o{ LOCATIONS : groups

    NOTE_TYPES ||--o{ NOTES : categorizes
    LOCATIONS ||--o{ NOTES : locates
    NOTES ||--o{ REMINDERS : triggers
```

### 3.2. Veritabanı Tabloları ve Alanları

#### `users` (Kullanıcılar)
| Alan Adı | Tip | Açıklama |
| :--- | :--- | :--- |
| `user_id` | `text` (PK) | Benzersiz kullanıcı kimliği |
| `email` | `text` (Unique) | E-posta adresi |
| `name` | `text` | Ad Soyad |
| `picture` | `text` | Profil resmi URL'i |
| `password_hash` | `text` | Şifrelenmiş parola (yerel hesaplar için) |
| `auth_provider` | `text` | Kimlik sağlayıcı (`email`, `google`) |
| `created_at` | `timestamp` | Kayıt tarihi |
| `updated_at` | `timestamp` | Son güncelleme |

#### `notes` (Notlar, Çizim, Outline ve Zihin Haritası İçerikleri)
| Alan Adı | Tip | Açıklama |
| :--- | :--- | :--- |
| `note_id` | `text` (PK) | Benzersiz not kimliği |
| `user_id` | `text` (FK -> users) | Notun sahibi |
| `slug` | `text` (Index) | SEO ve doğrudan erişim bağlantı adı |
| `title` | `text` | Not başlığı |
| `content` | `text` | Markdown metin / Vektör Çizim / Outline / Zihin Haritası verisi |
| `date` | `text` (Index) | ISO Tarih damgası |
| `tags` | `jsonb` (`string[]`) | Not etiketleri dizisi |
| `people` | `jsonb` (`string[]`) | Bahsedilen kişiler (`@isim`) |
| `location_id` | `text` (FK -> locations) | Bağlı coğrafi konum |
| `note_type_id` | `text` (FK -> note_types) | Not tipi (Düz Not, Toplantı, Kart vb.) |
| `custom_fields` | `jsonb` | Dinamik not tipi alan değerleri |
| `pinned` | `boolean` | Sabitlenmiş not durumu |
| `archived` | `boolean` | Arşivlenmiş not durumu (Varsayılan: `false`) |
| `is_encrypted` | `boolean` | Parola korumalı şifreli not durumu (Varsayılan: `false`) |
| `password_hash` | `text` | Güvenli SHA-256 + Salt parola özeti |
| `embedding` | `vector(768)` | AI Anlamsal arama vektör verisi |
| `ai_summary` | `text` | Yapay zeka tarafından üretilen özet |
| `created_at` / `updated_at` | `timestamp` | Oluşturma ve güncelleme zamanları |

#### `item_groups` (Öğe Grupları / Klasörler)
| Alan Adı | Tip | Açıklama |
| :--- | :--- | :--- |
| `group_id` | `text` (PK) | Benzersiz grup kimliği |
| `user_id` | `text` (FK -> users) | Grup sahibi |
| `name` | `text` | Grup adı |
| `type` | `text` | Grup türü (`tags`, `people`, `locations`) |
| `color` | `text` | HEX renk kodu |
| `created_at` / `updated_at` | `timestamp` | Zaman damgaları |

#### `note_types` (Dinamik Not Tipleri)
| Alan Adı | Tip | Açıklama |
| :--- | :--- | :--- |
| `type_id` | `text` (PK) | Tip kimliği (`type_plain`, `type_card` vb.) |
| `user_id` | `text` (FK -> users) | Özel not tipi oluşturan kullanıcı |
| `name` | `text` | Not tipi adı |
| `description` | `text` | Açıklama |
| `color` / `icon` | `text` | Renk ve Lucide ikon adı |
| `is_default` | `boolean` | Sistem varsayılanı mı? |
| `fields` | `jsonb` (`NoteTypeField[]`)| Dinamik form alanları (Tarih aralığı, dropdown, sayı vb.) |

#### `locations` (Kayıtlı Lokasyonlar)
| Alan Adı | Tip | Açıklama |
| :--- | :--- | :--- |
| `location_id` | `text` (PK) | Benzersiz konum kimliği |
| `user_id` | `text` (FK -> users) | Konum sahibi |
| `name` | `text` | Lokasyon adı (Örn: "Ofis", "Kadıköy") |
| `lat` / `lng` | `doublePrecision` | Enlem ve Boylam koordinatları |
| `group_id` | `text` (FK -> item_groups) | Bağlı olduğu grup/klasör |

#### `note_versions` (Not Versiyon Geçmişi & Değişiklik Günlüğü)
| Alan Adı | Tip | Açıklama |
| :--- | :--- | :--- |
| `version_id` | `text` (PK) | Benzersiz versiyon kimliği |
| `note_id` | `text` (FK -> notes) | Bağlı ana not kimliği |
| `user_id` | `text` (FK -> users) | Değişikliği yapan kullanıcı |
| `version_number` | `integer` | Sıralı versiyon numarası (`1`, `2`, `3`...) |
| `title` | `text` | İlgili versiyondaki başlık |
| `content` | `text` | İlgili versiyondaki Markdown/Çizim/Outline/Mindmap içeriği |
| `date` | `text` | ISO Tarih damgası |
| `tags` | `jsonb` (`string[]`) | Etiketler dizisi |
| `people` | `jsonb` (`string[]`) | Bahsedilen kişiler |
| `location_id` | `text` (FK -> locations) | Bağlı coğrafi konum |
| `note_type_id` | `text` (FK -> note_types) | Not tipi |
| `custom_fields` | `jsonb` | Dinamik alan değerleri |
| `change_summary` | `text` | Değişiklik açıklaması/özeti |
| `is_encrypted` | `boolean` | Şifreli not durumu |
| `password_hash` | `text` | Parola hash özeti |
| `created_at` | `timestamp` | Versiyon oluşturulma anı |

#### `tags` & `people` (Etiketler ve Kişiler)
- `tags`: `tag_id`, `user_id`, `name`, `group_id`, `created_at`
- `people`: `person_id`, `user_id`, `name`, `group_id`, `created_at`

#### `stickers` & `phrases` (Sticker/Emoji ve Anahtar Cümleler)
- `stickers`: `sticker_id`, `user_id`, `name`, `content`, `type` (`emoji` | `icon` | `sticker`), `group_id`, `created_at`.
- `phrases`: `phrase_id`, `user_id`, `name` (Anahtar Sözcük), `phrase` (Maks. 120 Karakterlik Metin), `group_id`, `created_at`.

#### `kanban_columns` & `reminders` & `files`
- `kanban_columns`: `column_id`, `user_id`, `name`, `color`, `order_index`.
- `reminders`: `reminder_id`, `user_id`, `note_id`, `at`, `text`, `fired`, `fired_at`.
- `files`: `file_id`, `user_id`, `original_filename`, `content_type`, `size`, `data_base64`, `is_deleted`.

---

## 4. Özel Motorlar ve Bileşen Mimarisi

### 4.1. 4'ü 1 Arada Not Formatı Serileştirme Standardı
Tüm not tipleri saf Markdown uyumlu olarak tek bir `content` sütununda saklanır:
1. **Zengin Markdown:** Standart GFM markdown metinleri, başlıklar, listeler ve `[[wikilink]]` referansları.
2. **Vektörel Çizim Tuvali (Drawing):** 
```drawing
{
  "version": 1,
  "elements": [
    { "id": "1", "type": "rectangle", "x": 100, "y": 80, "width": 120, "height": 60, "strokeColor": "#3b82f6" }
  ],
  "gridMode": "dots"
}
```
3. **Hiyerarşik Taslak (Outline Generator):**
```markdown
- [ ] 1. Proje Analizi ve Gereksinimler
  - [x] 1.1 Veritabanı Şemasının Hazırlanması
  - [-] 1.2 Arayüz Mockup Tasarımları
- [•] 2. Uygulama Geliştirme Aşaması
```
4. **Zihin Haritası (Mindmap Engine):**
```mindmap
# Ana Fikir / Proje Başlığı
- [blue] Araştırma ve Analiz
  - Rakip İncelemesi
  - Kullanıcı Görüşmeleri
- [amber] Mimari ve Altyapı
  - Veritabanı Şeması
  - Güvenlik ve Şifreleme
- [emerald] Arayüz ve Tasarım
  - [rose] Mobil Menubar
```

### 4.2. Dördüncü İçerik Modu: Zihin Haritası (Mindmap) Motoru
- **Çift Yönlü Ayrıştırıcı (`src/lib/mindmapParser.ts`):** Zihin haritaları hiyerarşik Markdown (`#`, `##`, `-`) ve `MindmapNode` ağacı arasında kayıpsız dönüştürülür. Düğüm renkleri `[blue]`, `[emerald]`, `[amber]`, `[purple]`, `[rose]` gibi etiketlerle markdown'a gömülür.
- **Etkileşimli Editör (`MindmapEditor.tsx`):**
  - Gerçek zamanlı dinamik genişlik ve Bézier eğrisi bağlantıları.
  - Alt dal (`+ Dal Ekle`), kardeş düğüm ekleme, düğüm silme, dal katlama/açma (`toggle collapse`).
  - Hızlı renk seçici paleti, düğüm üzerinde anında metin düzenleme (inline editing).
  - Tuval üzerinde Pan / Zoom (yakınlaştırma/uzaklaştırma), merkeze sıfırlama ve yüksek kaliteli SVG dışa aktarma (export).
  - Canlı Markdown taslak sekmesi ile anında ham metin senkronizasyonu.
- **Görsel Görüntüleyici (`MindmapViewer.tsx`):** Not kartlarında (`NoteCard.tsx`), not detayında (`NoteDetail.tsx`) ve Markdown kod bloklarında (`MarkdownView.tsx`) zihin haritalarını kompakt ve şık SVG ağaçları olarak canlı görselleştirir.

### 4.3. Üst Header ve Sol İkon Menü Çubuğu Mimarisi
- **Üst Header (`fixed top-0 left-0 lg:left-16 right-0 h-14`):**
  - Tüm sayfalarda üstte sabitlenmiş modern başlık çubuğu.
  - **Sağ Tarafta:** Inkwell Logosu ve Başlığı ("Inkwell" + tüy ikonu), Bildirimler & Hatırlatmalar dropdown menüsü, Tema değiştirici (Güneş/Ay) ve Kişisel Menü (Kullanıcı avatarı, e-posta, ayarlar ve çıkış).
  - **Sol Tarafta:** Mobil cihazlar için açılır menü (drawer) butonu.
- **Sol Bar (Sadece İkon Menü - `w-16 fixed left-0 top-0 bottom-0`):**
  - Masaüstü görünümünde `w-16` kompakt dikey menubar.
  - Üstte hızlı **"+ Yeni Not Ekle"** ikon butonu (`Plus`).
  - Ortada dikey gezinme ikonları: *Günlük Akış* (`/`), *Bütün Notlar* (`/notes`), *Zaman Çizelgesi* (`/timeline`), *Ağ Görünümü* (`/graph`), *Harita* (`/map`), *Kanban* (`/kanban`).
  - Altta *Ayarlar* (`/settings`) ikon butonu.
  - Her ikon için zengin CSS floating hover tooltip ve sol kenar aktiflik indikatörü.
  - Sayfa içerikleri `pt-14 lg:pl-16` düzeni ile header ve sol bar ile kusursuz hizalanmıştır.
- **Temiz Yeni Not Ekleme Sayfası (`src/pages/NewNotePage.tsx`):**
  - `/new` ve `/notes/new` rotalarında çalışan, dikkat dağıtıcı unsurlardan arındırılmış tam özellikli not editörü.
  - 4 içerik modu seçimi (Markdown, Çizim, Outline, Zihin Haritası), başlık, tarih, konum, dinamik not tipi alanları, parola korumalı şifreleme ve Tam Odaklanma Modu (Full Focus Mode) desteği.

### 4.4. Notu Böl (Split) ve Notu Birleştir (Merge)
- **Notu Böl (`NoteSplitView.tsx`, `src/lib/noteSplitMerge.ts`):**
  - Editörde ve yeni not ekranında artık bölme bloğu yoktur. Bölme, not kartının (liste görünümü) ve not detay sayfasının sağ üst köşesindeki üç nokta menüsünden **Notu Böl** ile yapılır.
  - Bu mod, kartın içinde notun satırlarını listeler; yeni notun başlayacağı satıra tıklamak oraya bir kesim koyar. Birden fazla kesim eklenebilir; her kesim etiketinde yeni notun başlığı görünür ve tek tıkla kaldırılabilir. Kod blokları ve tablolar bölünmez, tek parça olarak taşınır.
  - Onaylanınca önce yeni notlar oluşturulur (tarih, konum, kategori, tür, özel alanlar ve alanlar devralınır); hepsi oluşunca orijinal not ilk parçayla güncellenir ve sürüm geçmişine "Not N parçaya bölündü" kaydı düşer. Bir adım başarısız olursa oluşturulan notlar geri silinir. Yorumlar orijinal notta kalır.
  - Şifreli, arşivlenmiş ve çizim / outline / zihin haritası modundaki notlar bölünemez. Esc bölme modundan çıkar.
- **Notu Birleştir (Merge Note) Bloğu (`MergeNoteDialog.tsx`):**
  - Editörden "Notu Birleştir" seçildiğinde kullanıcının diğer notları aranabilir modalda listelenir (veya içerikteki `[[...]]` referansı seçilebilir).
  - Birleştirilen notun Markdown içeriği, konumu, etiketleri, kişileri, oluşturulma tarihi ve özel alanları mevcut notun altına zengin formatlanmış bir alıntı ve metadata bloğu olarak eklenir.
  - Birleştirme işlemi başarıyla tamamlandığında kaynak not veritabanından güvenli biçimde silinir (`DELETE /notes/:note_id`).

### 4.5. Not Şifreleme ve Kilit Mekanizması (Web Crypto API)
- **Kriptografik Güvenlik:** Parolalar SHA-256 ve 16-byte rastgele salt ile hashlenir (`src/lib/crypto.ts`). Parolanın kendisi asla düz metin olarak iletilmez veya saklanmaz.
- **Kilit Ekranı ve İçerik Koruma:** Şifreli notlar (`is_encrypted: true`), istemcide parola girilip doğrulanana kadar Markdown içeriğini, çizimleri, etiketleri ve gömülü yorumları gizler.
- **Kesintisiz Arama ve Takvim Uyumluluğu:** Not içeriği, başlığı ve etiketleri arka uç arama indeksinde (`GET /notes?q=...`) ve takvim filtrelerinde listelenmeye devam eder.

### 4.6. Genel Dosya ve Belge Yönetimi
- **Evrensel Format Desteği:** PDF, TXT, DOCX, XLSX, PPTX, MP4, MP3, ZIP vb. tüm yaygın dosya tipleri desteklenir (`FileUploadDialog.tsx`).
- **Markdown Entegrasyonu & Yeni Sekmede Açılma:** Yüklenen dosyalar metin içerisine `[📄 dosya_adi.pdf](/api/files/:file_id)` formatında yerleştirilir ve tıklandığında `target="_blank" rel="noreferrer"` ile yeni sekmede açılır.
- **Dinamik MIME ve Inline Dağıtım:** Sunucu tarafında `GET /files/:file_id` endpoint'i doğru `Content-Type` ve `Content-Disposition: inline` başlıklarıyla yanıt verir.

### 4.7. Gömülü Yorumlar ve Dinamik Etkileşim
- **İsteğe Bağlı (On-Demand) Yorum Formu:** Yorum ekleme alanı varsayılan olarak gizlidir; "Yorum Ekle" butonu ile açılır ve "İptal" veya başarılı gönderim ile kapanır (`NoteCommentsSection.tsx`).
- **Takvim Rozet Entegrasyonu:** Yorum tarihleri ayıklanarak dashboard takvim rozet sayımlarına ve gün bazlı filtrelere dahil edilir.

### 4.8. Kesintisiz CTRL+S Hızlı Kaydetme Motoru
- **Tüm İçerik Modlarında Kesintisiz Kayıt:** Kullanıcı *Metin (Markdown)*, *Çizim & Şema (Canvas)*, *Hiyerarşik Outline* veya *Zihin Haritası (Mindmap)* modlarından hangisinde çalışırsa çalışsın, `CTRL+S` (Mac için `Cmd+S`) yapıldığında düzenleme oturumundan (`editing: true`) çıkılmaksızın ve odak kaybolmaksızın not arka planda veritabanına (`PUT /notes/:id`) ve versiyon geçmişine kaydedilir.
- **Yeni Not Ekleme Akışında Kesintisiz Oturum (`NewNotePage.tsx`):** Yeni not oluştururken basılan ilk `CTRL+S`, notu veritabanında oluşturur (`POST /notes`) ve rota durumunu sessizce günceller; kullanıcının yazma/çizme akışını kesmeden sonraki tüm `CTRL+S` eylemleri mevcut notu güncellemeye (`PUT /notes/:id`) devam eder.
- **Evrensel Kısayol Yakalama:** Editör içindeki metin kutuları, tuval veya başlık alanlarında tarayıcının varsayılan sayfa kaydetme diyaloğu engellenerek anında sistem kayıt mekanizması tetiklenir.

### 4.9. Akıllı HTML'den Markdown'a Dönüştürücü Motoru (`htmlToMarkdown.ts`)
- **DOM Tabanlı Ayrıştırma:** Panodan yapıştırılan zengin HTML içerikleri DOM Parser ile taranarak başlıklar (`#`), kalın/italik/çizili stiller, sıralı/sırasız/görev listeleri (`- [ ]`), alıntılar (`>`), kod blokları (`` ` ``, ` ``` `), tablolar (`| col |`) ve görseller (`![]()`) biçimlendirilir.
- **Akıllı Bağlantı Sarmalama (Link Wrapping):** Kullanıcı editörde bir metin seçtikten sonra panodan URL yapıştırdığında, seçili metin kaybolmadan doğrudan `[seçili metin](yapıştırılan_url)` bağlantı sözdizimine dönüştürülür.
- **Görsel Panosu Entegrasyonu:** Panodan ekran alıntısı veya resim yapıştırıldığında arka uç API yükleme akışı otomatik tetiklenir.

### 4.10. Zaman Çizelgesi (Timeline) & Dinamik Dönem Yükleme Motoru (`TimelinePage.tsx`)
- **ISO Hafta Hesaplaması & Dinamik Periyot Motoru (`datetime.ts`):** `getISOWeekNumber` ve `formatDateKey` fonksiyonları ile haftalık ızgara haritalanır.
- **Dinamik Geriye/İleriye Genişletme:** Sayfanın üstündeki "Önceki 3 Ayı Yükle (-3 Ay)" ve altındaki "Gelecek 3 Ayı Yükle (+3 Ay)" butonları ile tarih aralığı akıcı olarak genişletilir.
- **Sabit Başlıklar & Gün Renklendirmesi:** Gün isimleri (Pazartesi-Pazar) üstte sabitlenir; not içeren gün hücreleri tema renginde vurgulanır ve not sayısı rozetleriyle desteklenir.
- **Pinli Notlar Sürükle-Bırak Sıralaması:** Sabitlenmiş notlar sağ panelde listelenir ve HTML5 Drag & Drop API ile serbestçe sıralanarak `localStorage` üzerinde saklanır.

### 4.11. İlişkili Notlar, Kart Referansları & Çift Tıklamayla Hızlı Düzenleme
- **Doğrudan Referans Oluşturma Modalı (`NoteDetail.tsx`):** Not detayında ilişkili notlar bölümünden "+ Yeni Referans Ekle" ile başlık, tip ve içerik girildiğinde mevcut nota `[[Başlık]]` wikilink referansı otomatik enjekte edilerek yeni not/kart üretilir.
- **Akıllı Çift Tıklama (Double-Click):** Not kartlarında, Kanban görevlerinde ve Not Detay sayfasında başlık ya da içeriğe çift tıklandığında buton ve form kontrolleri filtrelenerek doğrudan düzenleme moduna geçilir.

### 4.12. Alanlar (Areas) & Alan Haritası (`AreaMapView.tsx`)
- **Veri modeli:** `areas` tablosu (`parent_id` ile sınırsız derinlikte ana alan → alt alan hiyerarşisi, `archived`, `color`, `order_index`). Notlar `notes.area_ids` (JSONB) ile birden çok alana bağlanabilir. Yedekleme dışa/içe aktarımı alanları ve not bağlantılarını içerir.
- **API:** `GET/POST /api/areas`, `PUT /api/areas/:id` (taşıma döngü kontrolüyle), `PATCH /api/areas/:id/archive` (arşivleme alt alanlara yayılır; arşivden çıkarma üst alanları da geri getirir), `DELETE /api/areas/:id` (yalnızca arşivdeki alanlar; notlar silinmez, alt alanlar bir üst seviyeye taşınır), `PATCH /api/notes/:id/areas` (yeni sürüm oluşturmadan bağla/çıkar), `GET /api/notes?area_id=`.
- **Alan Haritası (`/graph`):** Merkezde "Alanlarım", iki yana dengelenmiş ana alanlar; daire yarıçapı alt alanlar dahil not sayısıyla (karekök ölçekli) büyür. Bir alana tıklamak alt alanlarını ve notlarını kademeli açar; tıklanan düğüm yerinde kalır ve açılan dal panelin altında kalmayacak şekilde görünür alana kaydırılır. Ortak notu olan alanlar kesikli "ilişki" çizgileriyle gösterilir. Eski ağ görünümü `/network` adresinde korunur.
- **Yönetim:** Sol ağaç panelinde ana alan / alt alan ekleme, yeniden adlandırma, renk, arşivleme ve Arşiv bölümünden geri alma/kalıcı silme; sağ panelde üst alan değiştirme, açıklama, not arayıp bağlama. Not sayfasında "Alanlar" çubuğu, not kartlarının alt satırındaki alan çipleri (anında kaydedilir) ve hızlı not kutusu ile yeni not ekranındaki alan alanı (`AreaField`) ile düzenleme moduna girmeden alan seçme veya yerinde yeni alan oluşturma. Son kullanılan alanlar yeni not eklerken tek tıklık öneri olarak çıkar (`localStorage: inkwell_recent_areas`). Alan listesi sayfadaki tüm kartlar arasında tek istekle paylaşılır.

### 4.13. Link Önizleme Kartları ve Otomatik Link Başlıkları (`LinkPreview.tsx`, `src/lib/linkTitles.ts`)
- **Önizleme kartı:** Kendi satırında duran bir link (çıplak URL, `<url>` veya `[Başlık](url)`) kart olarak gösterilir: link ikonu, sitenin favicon'u, sayfa başlığı, açıklama, alan adı ve varsa og:image küçük resmi. Metin içindeki linkler, başında link ikonu ve favicon olan satır içi bağlantılar olarak gösterilir. YouTube ve Google Haritalar linkleri gömülü oynatıcı/harita olarak kalır.
- **Veri:** `GET /api/link-preview?url=` sayfanın başlığını (og:title / twitter:title / <title>), açıklamasını, og:image'ını ve favicon'unu (`link rel=icon`, yoksa `/favicon.ico`) döner. Mevcut SSRF korumaları (özel/yerel adres engeli, her yönlendirmede yeniden doğrulama, 2 MB sınırı) geçerlidir; ulaşılamayan adreslerde yalnızca alan adı döner, favicon tahmin edilmez. Sonuçlar sunucuda 30 dk, istemcide oturum boyunca önbelleğe alınır.
- **Başlıkları nota yazma:** Not kartı veya detay sayfası açıldığında, notta başlıksız link varsa `POST /api/notes/:id/link-titles` çağrılır. Sunucu sayfa başlıklarını çekip linkleri markdown içinde `[Sayfa Başlığı](url)` olarak yeniden yazar. Kod blokları, satır içi kod, görseller, kullanıcının kendi verdiği başlıklar, yorum bloğu ve gömülü (YouTube/Harita) linkler değiştirilmez; başlıktaki markdown karakterleri (`# @ [ ] *` vb.) kaçışlanır, böylece yeni etiket/kişi oluşmaz. Bu bir biçim düzeltmesidir: yeni sürüm oluşturmaz ve not bu arada değiştiyse yazmaz. Arşivli ve şifreli notlara dokunulmaz.

### 4.14. Google Takvim Entegrasyonu (Ayarlar > Google Takvim)
- **Bugün > Ajanda:** Bağlıysa günün Google Takvim etkinlikleri timelog'ların yanında saatine göre (tüm gün olanlar saatlerin üstünde) mavi olarak görünür. "Not yap" etkinliği tek tıkla nota çevirir: not etkinliğin başlangıç saatine tarihlenir ve `custom_fields.gcal_event_id` ile etkinliğe bağlanır; aynı etkinlik ikinci kez not olmaz, düğme "Not" bağlantısına döner (`GET /api/integrations/google-calendar/converted?ids=…`). Ayın değerlendirmesindeki "Kayıtlı gün" ve "Yazılan not" da bu notları sayar.
- **Tek seferlik bağlantı:** Ayarlar'daki "Google Takvim" sekmesinden "Google Takvim'i bağla" ile Google izin ekranı açılır (`access_type=offline`, `prompt=consent`, kapsam: `calendar.events.readonly`). Google'ın verdiği yenileme belirteci `google_integrations` tablosunda AES-256-GCM ile şifreli saklanır; erişim belirteci süresi dolunca sunucu kendisi yeniler. Sayfa yenilense veya oturum yeniden açılsa da bağlantı sürer.
- **Akış:** `POST /api/integrations/google-calendar/connect` imzalı bir `state` (10 dk) ile izin adresini döner; mevcut `/api/auth/google/callback` adresi bu state'i tanıyıp bağlantıyı kaydeder. Geri dönüşü tamamlayan tarayıcının oturumu, bağlantıyı başlatan kullanıcıyla eşleşmek zorundadır. Açılır pencere engellenirse akış aynı sekmede sürer ve Ayarlar'a geri döner.
- **Etkinlikler:** Takvim paneli etkinlikleri `GET /api/integrations/google-calendar/events?time_min=&time_max=` ile sunucu üzerinden okur; Google belirteci tarayıcıya hiç gelmez. Bağlı değilse panel "Ayarlar'dan bağla" düğmesi gösterir.
- **Bağlantıyı kaldırma:** Yalnızca Ayarlar'dan yapılır (`DELETE /api/integrations/google-calendar`): belirteç Google'da iptal edilir ve kayıt silinir. Kullanıcı erişimi Google hesabından geri alırsa (`invalid_grant`) kayıt otomatik silinir ve yeniden bağlanması istenir.
- Google Drive yedeklemesi Firebase akışıyla ayrı çalışmaya devam eder; Firebase sağlayıcısından takvim kapsamı kaldırıldı.

### 4.15. Progressive Web App (`public/`, `src/lib/pwa.ts`)
- **Manifest (`public/manifest.webmanifest`):** Ad, `standalone` görünüm, tema/arka plan rengi, 192/512 px normal ve maskelenebilir simgeler (`public/icons/`, uygulamadaki tüy logosu) ve "Yeni Not", "Bütün Notlar", "Alan Haritası" kısayolları. `index.html` manifest, favicon, Apple touch icon, iOS meta etiketleri ve açık/koyu tema renklerini içerir.
- **Service worker (`public/sw.js`):** Sayfa gezintileri ağ öncelikli; ağ yoksa `offline.html` gösterilir ve bağlantı gelince sayfa kendini yeniler. `/assets/*` (hash'li derleme çıktıları) önce önbellekten, simgeler/manifest/Google Fonts/Leaflet CSS stale-while-revalidate ile gelir. `/api`, `/auth`, yüklenen dosyalar ve harita karoları önbelleğe alınmaz; özel not verisi cihazda saklanmaz. Önbellekler sürüm adıyla tutulur, yeni sürümde eskileri silinir.
- **Kayıt ve yükleme:** `setupPwa()` worker'ı yalnızca üretim derlemesinde kaydeder (geliştirmede Vite HMR etkilenmez) ve `beforeinstallprompt` olayını yakalar. Yükleme düğmesi kullanıcı menüsünde ve Ayarlar > Görünüm'deki "Uygulama olarak kullan" kartında; iOS'ta "Ana Ekrana Ekle" talimatı gösterilir.
- **Sunucu:** `sw.js`, `index.html`, manifest ve çevrimdışı sayfa `Cache-Control: no-cache` ile, `/assets/*` bir yıllık `immutable` önbellek başlığıyla sunulur; manifest `application/manifest+json` tipindedir.

### 4.16. Bilgi Çalışma Alanı — Faz 1 (Yakalama, Gelen Kutusu, Bugün, Nesneler)
Ürün yönü ve fazlar: `PRODUCT_ARCHITECTURE.md`, `TECHNICAL_ROADMAP.md`, `DATABASE_MIGRATION_PLAN.md`, `UX_REDESIGN_PLAN.md`.
- **Nesne modeli:** `notes` satırı artık "nesne"dir; yeni sütunlar `workspace_id`, `space_id`, `visibility`, `source`, `ai_meta`. Tipler `note_types` üzerindedir (Nesne Tipleri 2.0): Fikir, Proje, Kişi, Toplantı, Etkinlik, Kitap, Araştırma Makalesi, Makale/Web, Alıntı, Referans, Konum, Dosya, Günlük Not yerleşik; özellik şemaları mevcut alan editörüyle çalışır.
- **Göç defteri:** `schema_migrations` + `src/db/migrations.ts`; yalnızca ekleyici DDL, veri doldurmaları bir kez çalışır (kişisel çalışma alanı/bölüm ve wikilink ilişkileri).
- **İlişkiler:** `object_relations` (tipli, iki yönlü) ve `relation_types` (yerleşik + kullanıcı tanımlı). `[[wikilink]]`ler her kayıtta `links_to` ilişkisine eşitlenir; geri bağlantılar ilişkilerden gelir. Not sayfasında "İlişkiler" paneli.
- **Bölümler (Spaces):** Her kullanıcıya kişisel çalışma alanı ve "Kişisel" bölümü. `/spaces`. ("Alanlar" adı mevcut Areas özelliğine ait olduğu için Spaces "Bölümler" olarak adlandırıldı.)
- **Evrensel yakalama:** Başlıktaki "Aklında ne var?" alanı (`C`), `POST /api/capture`. Enter → Gelen kutusu (arka planda işlenir), Ctrl/⌘+Enter → doğrudan not. Dosya ve yapıştırılan görsel desteklenir. İşleme hattı: bağlantı önizleme → tip tespiti → başlık/özet/etiket/kişi/tarih/görev → somut gerekçeli bağlantı önerileri. AI anahtarı yoksa kural tabanlı çıkarım kullanılır ve arayüzde öyle etiketlenir.
- **Gelen kutusu (`/inbox`):** Yeni / İşleniyor / İncelemeye hazır / İşlendi / Hata. Tümünü kabul et, Düzenle, Yapay zekasız kaydet, Reddet (ham metin silinmez), Tekrar işle, toplu kabul; J/K/A/E/S/R kısayolları.
- **Bugün (`/today`):** Otomatik günlük not, zaman bloklarından gün çizelgesi, açık görevler, hatırlatmalar, günün yakalamaları; o gün yakalananlar günlük nota `captured_on` ilişkisiyle bağlanır.
- **Ana sayfa = Bugün (`/`):** Ayrı ana sayfa kaldırıldı; `/` Bugün sayfasını açar. `/today` ve `/home` adresleri `/`a yönlenir, `/today/:tarih` çalışmaya devam eder. Eski günlük akış `/feed` adresinde.
- **Şablonlar (Ayarlar > Şablonlar):** Yerleşik şablonların (Günlük, Toplantı, Proje, Araştırma) başlık ve içerik metni düzenlenebilir, gizlenebilir, varsayılana döndürülebilir; kendi şablonların seçtiğin tipte tek bir nesne oluşturur ve eklenip düzenlenip silinebilir. Yer tutucular: `{{tarih}}`, `{{başlık}}`. Tablo: `user_templates`.
- **Yakalama penceresi:** Başlıktaki alan tıklanınca (ya da `C`) yakalama penceresi ekranın tam ortasında açılır; Esc taslağı silmeden kapatır.
- **Arama ve komut paleti:** `Ctrl/⌘+K`, `/`, `g h|i|t|k|s`; `/api/search` başlık, içerik, etiket, kişi, tip ve gelen kutusunda arar; parola kilitli notların yalnızca başlığı aranır.
- **Şablonlar:** Toplantı (katılımcı Kişi nesneleri + proje), Proje (görev kartları), Araştırma (sorular + makaleler), Günlük — bağlı nesneler oluşturur.
- **Yapay zeka anahtarı (Ayarlar > Yapay Zeka):** Kullanıcı kendi Google Gemini, Anthropic Claude ya da OpenAI anahtarını girer; anahtar `ai_settings` tablosunda AES-256-GCM ile şifreli saklanır, tarayıcıya yalnızca son 4 karakteri döner. Yeni anahtar kaydedilirken gerçek bir çağrıyla doğrulanır; doğrulanamayan anahtar etkinleştirilmez. Sıra: kullanıcının anahtarı → sunucunun `GEMINI_API_KEY` ya da `OPENAI_API_KEY`'i → kural tabanlı çıkarım.
- **Faz 2 — Ask Inkwell (`/ask`):** Notlarına soru sor. Hibrit arama kullanılıyor: metin (BM25), anlam (embedding) ve ilişki komşuluğu; tip, bölüm, tarih ve etiket filtresi de var. Yanıttaki her bilgi `[n]` ile kaynak nota bağlanır ve geçersiz kaynak numaraları silinir. Yapay zeka kapalıysa yalnızca ilgili notlar listelenir. Parola kilitli notlar hiçbir zaman aranmaz ve modele gönderilmez.
- **Faz 2 — Yapay zeka eylemleri:** Not sayfasındaki "Yapay zeka" panelinde Özetle, Yeniden yaz, Çevir, Açıkla, Taslak, Görevler, Etiketler, Araştırma soruları, İçgörüler, Toplantı notu, Proje özeti, İlgili notlar, Bağlantılar, Çelişkiler ve Karşılaştır var. Sonuçlar öneridir; "Nota ekle" yeni bir sürüm oluşturur.
- **Faz 2 — Ağ görünümü (`/network`):** Tipli ilişki çizgileri; nesne tipi, ilişki tipi, tarih, bölüm ve kişi filtreleri; seçilen not için tipli ilişkiler ve "İlgili notları bul". "Beklenmedik bağlantılar" yalnızca yapay zekanın iki nottan alıntıyla açıklayabildiği somut bağlantıları gösterir.
- **Faz 2 — Embedding'ler:** Kayıt sırasında beklenmeden, arka planda üretilir. Her vektör hangi modelden geldiğini `embedding_model` sütununda tutar.
- **Faz 2.5a — Günlük Defter (bullet journal) hızlı kayıt:** Bugün sayfasındaki hızlı kayıt satırı, girilen satırı günlük notun `## Kayıt` bölümüne ekler; günlük not yoksa oluşturur (`POST /api/today/log`). Satır başı kısayolları: `.` ya da `t` görev, `o` etkinlik, `-` not; ardından `!` öncelikli, `?` araştırılacak. "Ayrı not" seçeneği eskisi gibi günlük nota bağlı ayrı bir not oluşturur. Notlarda yazım: `- [ ]` açık, `- [x]` tamamlandı, `- [>]` taşındı, `- [<]` ileriye planlandı, `- [-]` iptal, `- [o]` etkinlik, `- metin` not. Her görevin yanındaki menüden durum değiştirilir (`PATCH /api/notes/:id/tasks` artık `state` da alır; `checked` çalışmaya devam eder). Görev ilerlemesi yalnızca açık ve tamamlanan görevleri sayar. Yeni günlük not şablonu `## Kayıt` / `## Yansıma` bölümlerinden oluşur; özelleştirilmiş günlük şablonlar korunur.
- **Faz 2.5b — Aylık kayıt, Gelecek kaydı, Taşıma:** Menüdeki "Defter" grubunda. Aylık kayıt (`/journal/month/2026-11`) solda ayın günlerini (günlük notlardaki etkinlikler ve görev sayılarıyla, ayrıca o güne tarihlenen diğer notlar; bir günde ilk 5 not, gerisi "+N not daha" ile o günün sayfasında), sağda ayın sayfasını (Hedefler, Görevler, Notlar) gösterir; sayfa ilk kayıtla oluşturulur. Gelecek kaydı (`/journal/future`) önümüzdeki 12 ayın aylık kayıtlarındaki görev ve etkinlikleri listeler. "Taşınacaklar" (Bugün ve bu ayın sayfasında) önceki günlerde ve aylarda açık kalan görevleri gösterir: **Bugüne** (eski satır `[>]` olur ve bugünün kaydına kopyalanır), **Aya** (eski satır `[<]` olur ve seçilen ayın Görevler bölümüne eklenir), **İptal** (`[-]`). Eski satırın sonuna gittiği sayfanın bağlantısı eklenir (`→ [[Günlük not · …]]`); hiçbir şey silinmez.
- **Faz 2.5c — Koleksiyonlar ve Dizin:** Koleksiyon, bir konu etrafındaki liste nesnesidir (`/journal/collections`); öğeler `## Liste` bölümüne hızlı kayıtla eklenir, başka notlar "parçası" ilişkisiyle bağlanır ve koleksiyonda listelenir. Dizin (`/journal`) aylık kayıtları, kayıt olan ayları, koleksiyonları ve en çok kullanılan etiketleri gösterir. Kısayollar: `g m` aylık kayıt, `g j` dizin.
- **Faz 2.5d — Alışkanlıklar ve ruh hali:** "Defter > Alışkanlıklar" (`/journal/habits`) ayın her günü için bir tablo gösterir; hücreye tıklayınca o gün işaretlenir, 🔥 seri sayısı (bugün ya da dün biten ardışık gün) ve ay toplamı görünür. Ruh hali ve enerji satırlarında hücre 1→5→boş döner. Bugün sayfasındaki "Alışkanlıklar ve ruh hali" kartından da işaretlenir. Arşivlenen alışkanlığın geçmişi korunur; silme onay ister ve geçmişi de siler. Veriler `habits`, `habit_logs`, `day_ratings` tablolarında tutulur.
- **Faz 2.5e — Yansıma ve aylık değerlendirme:** Bugün sayfasında her gün değişen bir yansıma sorusu (pazar günleri haftalık soru), ayın sayfasında aylık soru çıkar; cevap sayfanın `## Yansıma` bölümüne "- **Soru** cevap" olarak yazılır. Ayın sayfasındaki "Ayı değerlendir" düğmesi ayın kayıtlarından sayıları çıkarır (yapılan/açık/taşınan/planlanan/iptal görevler, etkinlikler, en az iki kez ertelenenler, alışkanlıklar, ruh hali ve enerji ortalaması). Yapay zeka etkinse, kayıtlara `[n]` ile dayanan kısa bir değerlendirme yazar; kaynak numaraları doğrulanır. Yapay zeka kapalıysa yalnızca sayılar gösterilir. "Ayın sayfasına ekle" metni `## Değerlendirme` başlığıyla ekler, kaynakları `[[bağlantı]]`ya çevirir. Parola kilitli notlar hiçbir zaman okunmaz.
- **Faz 3a — Paketler ve ödeme (iyzico):** Ayarlar > "Paket ve Ödeme"de mevcut paket, kullanım (nesne, depolama, üye, aylık yapay zeka çağrısı) ve paketler görünür. Ödeme iyzico'nun güvenli ödeme sayfasında, seçilen dönem (aylık/yıllık) için tek seferlik alınır; otomatik yenileme yoktur, süre bitince varsayılan (ücretsiz) pakete dönülür ve hiçbir veri silinmez. Sınıra ulaşınca yalnızca yeni ekleme durur. Ödeme, iyzico'dan geri okunup imzası, tutarı ve sipariş numarası doğrulandıktan sonra işlenir.
- **Faz 3a — Ekip çalışma alanları:** Ayarlar > "Ekip"te ekip çalışma alanı oluşturulur, e-postaya özel davet bağlantısıyla (7 gün, tek kullanımlık) üye eklenir, roller (Sahip, Yönetici, Editör, Yorumcu, İzleyici) atanır. Ekip alanındaki notları üyeler rollerine göre görür ve düzenler; kişisel çalışma alanı hiç paylaşılmaz. E-posta gönderimi yoktur, bağlantıyı davet eden paylaşır. Ekip notları şimdilik tüm notlar, takvim, arama ve Ask listelerinde görünmez; Ekip sekmesinden açılır.
- **Yer imi ve resim notları:** Üç sabit (değiştirilemeyen, silinemeyen) not tipi vardır: **Yer İmi** (`type_bookmark`), **Tekli Resim** (`type_image`), **Çoklu Resim** (`type_gallery`). Not kaydedilirken tip içerikten belirlenir (`src/lib/mediaNotes.ts`): bağlantıyla başlayan kısa not yer imi, tek ya da birden çok resimden oluşan kısa not resim notudur; resim eklenip çıkarıldıkça tekli/çoklu değişir, elle seçilen başka bir tip korunur. Listelerde yer imi kapak resimli satır, tekli resim büyük görsel, çoklu resim kolaj olarak görünür. Bütün Notlar'da not tipi filtresinden bu tiplerden biri seçilince yer imleri liste/kart, resimler sütunlar hâlinde dizilir. Eski düz notlar ve Raindrop yer imleri ilk açılışta bir kez bu tiplere geçirilir.
- **Ölü bağlantılar:** Notlardaki web bağlantıları arka planda ziyaret edilir (`server/services/linkHealth.ts`, `link_checks` tablosu) ve açılmayanlar listelerde ve not içinde **Ölü link** etiketiyle görünür. 404/410 yanıtı ya da var olmayan alan adı hemen, ulaşılamayan veya 5xx veren site saatler arayla üç başarısız denemeden sonra ölü sayılır. Sağlam bağlantılar haftada bir, ölüler günde bir yeniden denenir. Parolalı notlar taranmaz.
- **Kenar çubuğu öğeleri:** Etiket, kişi, konum, emoji ve cümle satırlarında yalnızca ayarlar simgesi vardır; ad, grup ("Gruba taşı"), arşivleme ve silme ayarlar penceresindedir. Etiket, kişi ve konumların sağında arşivlenmemiş not sayısı görünür (`GET /api/item-counts`, seçili çalışma alanına göre). Arşivlenen öğe kenar çubuğundan kalkar, notlardaki kullanımı sürer; kenar çubuğu aramasında "Arşivden" bölümünde, editörün `#`/`@` önerilerinde "Arşivde" yazısıyla çıkar. Ayarlar > Çalışma Alanları arşivlenenleri çalışma alanına göre listeler ve geri alır (`GET /api/archived-items`; konumlar en çok kullanıldıkları alanda görünür). Öğeler yer imi ve resim kartlarının üzerine de bırakılabilir. Yazısı olmayan bloklara (resim, çizim, tablo…) ya da karta bırakılan öğe notun son satırına yazılır; eski sürümlerin blokta gizli tuttuğu öğeler not düzenlenince bu satıra taşınır.
- **Veri dışa / içe aktarma:** Ayarlar'da tek sekme: JSON yedeği indir, JSON yedeğinden yükle, başka uygulamadan (Raindrop.io) içe aktar. Eski `?tab=import` adresi aynı sekmeyi açar.
- **Düzenlenmiş resimler:** Blok editöründe yapılan kırpma, döndürme, çevirme ve renk ayarları not içinde, listelerde ve büyütülmüş görünümde de uygulanır (`src/lib/imageEdit.ts`); dosyanın kendisi değişmez.
- **Faz 3a — Yönetim paneli (`/admin`):** Platform yöneticileri (veritabanında `users.is_admin = true` olan ya da `INKWELL_ADMIN_EMAILS` listesindeki hesaplar) toplam ve yeni üye sayısını, paketlere göre dağılımı ve yakında bitecek abonelikleri görür; üyeleri (üyelik başlangıcı ve süresi, paketin başlangıcı, bitişi ve kalan günü, kullanım, pakete göre süzme, paket değiştirme, devre dışı bırakma), ekipleri, paketleri (fiyat, sınırlar, özellikler, satışta/varsayılan), ödemeleri ve denetim kayıtlarını yönetir; bir üyeye ya da ekibe elle paket tanımlanabilir. Tüm yönetim ve ödeme işlemleri denetim kaydına yazılır.
- **Faz 2 — OpenAI:** Ayarlar > Yapay Zeka'da Gemini ve Claude'un yanında OpenAI de seçilebilir (varsayılan model `gpt-6.2-sol`). OpenAI ile çıkarım, Ask Inkwell, yapay zeka eylemleri, görsel/PDF metni, anlamsal arama (768 boyutlu embedding) ve ses dökümü çalışır. Sunucu anahtarı `OPENAI_API_KEY`.
- **Faz 2 — Ses dökümü:** Gelen kutusuna eklenen ses dosyaları (mp3, m4a, wav, ogg, webm, flac…) Gemini ya da OpenAI ile kelimesi kelimesine yazıya dökülür; metin gelen kutusunda "Ses dökümü" altında görünür, çıkarımda kullanılır ve kaydedince nesnenin `## Ses dökümü` bölümüne eklenir. Claude ses dökümü yapmaz; yapay zeka kapalıysa nedeni yazılır. Tarayıcıda kayıt henüz yok.
- **Faz 2 — 3B grafik:** Ağ görünümünde "3B" düğmesi grafiği üç boyutlu gösterir (`/network?view=3d`): sürükleyince döner, Shift ile kaydırır, tekerlekle yakınlaşır; uzaktaki düğümler soluk çizilir. Filtreler, vurgulama ve not paneli aynen çalışır.
- **Faz 2 — pgvector (yalnızca Postgres):** Sunucuda pgvector eklentisi varsa embedding'ler `notes.embedding_vec` sütununda da tutulur ve en yakın notlar veritabanında bulunur. PGlite'ta ve eklentisiz Postgres'te vektörler eskisi gibi sunucuda karşılaştırılır. `INKWELL_PGVECTOR=off` kapatır.
- **Faz 2 — Arama veritabanında:** Arama artık Postgres tam metin aramasıyla çalışır (`notes.search_tsv` sütunu ve GIN indeksi). Türkçe harfler katlanır ("istanbul" "İstanbul"u bulur), kelimenin başı eşleşir ("toplantı" "toplantısı"nı bulur; kelimenin ortası artık eşleşmez). Kod blokları ve HTML yorumları aranmaz, parola kilitli notların yalnızca başlığı aranır. Ask Inkwell ve "İlgili notlar" da adayları veritabanından seçer; yalnızca bu adaylar sıralanır.
- **Faz 2.5f — Defterin diğer bölümlerle bağlantısı:** Gelen kutusundaki bir yakalama "Günün kaydına" menüsüyle (ya da `L` kısayoluyla) yakalandığı günün kaydına tek satır görev, etkinlik veya not olarak eklenir; ham metin yakalamada saklanır. "Defter > Kayıtlar" (`/journal/bullets`) bütün notlardaki bullet'ları listeler: açık görevler, `!` öncelikliler, `?` araştırılacaklar, taşınan ve planlananlar, yapılanlar, iptaller, etkinlikler, notlar; metin ve tarih aralığıyla daraltılır, açık görev listeden tamamlanabilir. Görev menüsündeki "Kanban kartı yap" görevi Kanban panosunun ilk sütununa kart olarak ekler; görev açık kalır ve sonuna "→ [[Kart]]" bağlantısı eklenir. Arşivlenmiş ve parola kilitli notlar listelenmez. Ask Inkwell'de bullet türüne göre filtre yoktur.
- **Faz 2b — Dosyalardaki metin:** Gelen kutusuna eklenen Word (DOCX), PowerPoint (PPTX), Excel (XLSX) ve metin dosyalarının metni sunucuda, yapay zekasız okunur. Görsel ve PDF'lerdeki metin (OCR, kartvizit, beyaz tahta, ekran görüntüsü) Ayarlar > Yapay Zeka'da seçili Gemini ya da Claude ile okunur; model metni olduğu gibi aktarır, özetlemez. Okunan metin gelen kutusunda "Dosyadaki metin" altında görünür, çıkarımda kullanılır ve kaydedince nesnenin `## Dosyadaki metin` bölümüne eklenir. Yapay zeka kapalıysa görsel ve PDF için nedeni yazılır. Not sayfasındaki Yapay zeka panelinde "Dosyalardaki metin" eylemi, nottaki ekli dosyaları (en fazla 5) okur; sonuç öneridir, "Nota ekle" ile yeni sürüm olarak eklenir. PDF'in yapay zekasız okunması ve ses dökümü henüz yok.
- **Faz 2b — Yapay zeka kullanımı:** Her gerçek model çağrısı `ai_runs` tablosuna yazılır (sağlayıcı, model, iş, girdi/çıktı token, hata, süre). Ayarlar > Yapay Zeka'daki "Kullanım · son 30 gün" kartı çağrı sayısını, token toplamlarını, işe göre dağılımı ve günlük çağrıları gösterir. Ücret hesabı yapılmaz; faturalandırma sağlayıcının kendi panelindedir.
- **Parola kilidi:** Eski "şifreleme" bir şifreleme değildir (içerik düz metin saklanır); arayüzde "Parola kilidi" olarak yeniden adlandırıldı.
- **Testler:** `npm test` (birim), `INKWELL_BASE_URL=… npm run test:api` (çalışan sunucuya karşı uçtan uca).

---

## 5. Gün Gün Kronolojik Geliştirme Günlüğü

### 📅 19 Ağustos 2026
- **Proje Temelleri ve Depo Başlatma:**
  - `inkwellV2` projesinin temel yapısı kuruldu, Vite ve React ortamı oluşturuldu (`74d3ce3`).
  - Tailwind CSS temaları, Bricolage Grotesque ve JetBrains Mono yazı tipleri ile kağıt dokusu (`paper`) arayüz temeli entegre edildi.

---

### 📅 20 Ağustos 2026 (Ana Geliştirme & Dönüm Noktaları)

#### 09:00 - 12:00: Kimlik Doğrulama, PGlite ve Ağ Grafiği (Graph View)
- **OAuth & Veritabanı Esnekliği:**
  - Google OAuth girişi ve yerel e-posta/şifre doğrulaması güçlendirildi (`4ecc2d1`).
  - Yerel geliştirme için embedded PostgreSQL (`PGlite`) desteği eklendi (`5a3966f`).
- **Ağ Grafiği (Graph View) & Wikilink Motoru:**
  - `[[Not Adı]]` sözdizimi ile notlar arasında iki yönlü referanslama altyapısı kuruldu (`a2ba599`).
  - Notlar arası ilişkileri 2D etkileşimli yerçekimi tabanlı canvas üzerinde görselleştiren **Graph View** sayfası geliştirildi.
  - Kanban panosu ile 'Kart' not tipi arasında tam senkronizasyon sağlandı (`e9c2806`, `15649c1`).

#### 12:00 - 15:00: Dağıtım Altyapısı, Kalıcı Depolama ve Harita Entegrasyonu
- **Coolify & Docker Yapılandırması:**
  - Üretim ortamı için optimize edilmiş çok aşamalı (multi-stage) `Dockerfile`, Docker healthcheck ve kalıcı disk birimi (`DATA_DIR`) entegre edildi (`a9ace08`, `92fb5b6`, `bb5927a`).
- **Harita & GPS Geliştirmeleri:**
  - Google Maps Platform API anahtarı girilmediğinde devreye giren modern **Leaflet/CartoDB Voyager** harita motoru geliştirildi (`0636141`).
  - Tarayıcı GPS servisiyle mevcut konum tespiti ve tek tıkla GPS koordinatına not yazma özelliği eklendi (`a535610`).
  - Not detay sayfasının altına o nota referans veren (`[[...]]`) tüm ilişkili notları listeleyen bölüm eklendi (`3e8724c`).

#### 15:00 - 17:00: 3'ü 1 Arada Not Motoru, Sadeleştirme ve Hata Düzeltmeleri
- **3'ü 1 Arada Not Editörü & Görüntüleyicisi:**
  - Not detay sayfasına **Markdown**, **Excalidraw benzeri Vektörel Çizim Tuvali** ve **Sürükle-Bırak Hiyerarşik Outline Generator** modları eklendi (`3e66582`).
  - Çizimlerin dashboard ve not kartları listesinde canlı vektör olarak önizlenmesi sağlandı.
- **Kategori Modelinin Kaldırılması & Sidebar Gruplama:**
  - Not veri modelinden kategori seçeneği tamamen çıkarılarak sadeleştirildi.
  - Sol kenar çubuğunda (Sidebar) Etiket, Kişi ve Konumlar için sürükle-bırak ve 1-tık klasör gruplama özelliği tamamlandı (`6ae878c`).
- **Harita Arama & Katman Hatalarının Giderilmesi:**
  - Harita üzerinde Google Maps benzeri gerçek zamanlı arama barı ve üst kontrol araç çubuğu oluşturuldu (`01d1c41`, `41b0f7b`).
  - Arama açılır menüsünün haritanın arkasında kalması sorunu `z-[2000]` katmanlama ve overflow düzenlemeleri ile çözüldü (`2d4d44a`).
  - Not detayında kalan eski kategori referansı giderildi (`0c11a40`).
  - Markdown içerisindeki `http://` satırlarının otomatik linklenmesi ve uzun kelimelerin kutuya sığdırılması (`overflow-wrap: anywhere`) tamamlandı (`7f16ddf`).

---

### 📅 21 Ağustos 2026
- **Kapsamlı Proje Dokümantasyonu ve Sistem Mimarisi:**
  - Tüm teknolojik bileşenlerin, veri modellerinin ve kronolojik geçmişin eksiksiz olarak `PROJECT_DOCUMENTATION.md` dosyasına işlenmesi tamamlandı (`b7a7432`).
- **Sunucu Taraflı Arama, Sayfalama ve Listeleme Performansı:**
  - `server.ts` içerisindeki `/notes` endpoint'i `q` parametresi ile başlık, içerik, etiket ve kişi alanlarını doğrudan arka uçta (backend) filtreleyecek şekilde güncellendi.
  - Not listeleri 10'arlı gruplara bölündü (`limit=10`, `offset=0, 10, 20...`, `paginate=true`).
  - Listenin sonuna gelindiğinde yeni 10 notu dinamik olarak çeken şık "Daha Fazla Yükle (Load More)" mekanizması `AllNotes.tsx` ve `Dashboard.tsx` sayfalarına entegre edildi.
- **Not Arşivleme & Kilitli Eylemler Mekanizması:**
  - Veritabanı ve TypeScript modellerine `archived: boolean` alanı eklendi (`ALTER TABLE notes ADD COLUMN IF NOT EXISTS archived BOOLEAN DEFAULT false;`).
  - Not kartlarının üç nokta (`...`) menüsüne ve not detay sayfasına **"Arşivle" / "Arşivden Çıkar"** seçeneği entegre edildi (`PATCH`/`POST`/`PUT /notes/:note_id/archive`).
  - Bir not arşivlendiğinde `Edit` (Düzenle), `Delete` (Sil) ve `Pin` (Sabitleme) eylemleri hem arayüzde kilitlenir hem de arka uçta (`PUT`/`DELETE`/`PATCH /pin` 403 Forbidden) korumaya alınır.
  - Arşivlenen notlar varsa panodan otomatik olarak çıkarılır (`pinned = false`), arayüzde silik ve gri tonlu (`opacity-60 grayscale-[40%] border-dashed bg-muted/30`) olarak ve "Arşivlendi" rozetiyle listelenir; arşivden çıkarıldığında tüm düzenleme, silme ve pinleme yetenekleri anında eski haline döner.
- **Yeni Zaman Bloğu (Time Slot) Not Bloğu ve Otomatik Süre Hesaplama:**
  - Markdown içerikleri için standart code fence (` ```timeslot `) formatında yeni bir zaman bloğu tasarlandı (`src/lib/timeslot.ts`).
  - **CSS RGBA Renk Formatı ve Etiket Çakışmasını Önleme:** Hex renk kodlarının (`#3b82f6`) sistem tarafından etiket (#tag) olarak algılanmasını önlemek için standart CSS `rgba(...)` renk formatına (`rgba(59, 130, 246, 1)`) geçildi; sunucu tarafındaki etiket/kişi ayıklama regex'i kod bloklarını filtreleyecek şekilde güçlendirildi.
  - **5 Temel Bilgi ve Süre Gösterimi:** Başlangıç zamanı, bitiş zamanı, işin adı/başlığı, detaylı açıklama ve blok rengi ile canlı hesaplanan süre rozeti (`⏱️ 1 sa 30 dk`) görsel kart üzerinde formatlanır (`TimeSlotCard.tsx`).
  - **Editör Entegrasyonu:** Editör araç çubuğuna ("Zaman Bloğu") butonu ve `/timeslot` slash komutu eklendi. Renk paleti seçimi ve canlı önizleme sunan `TimeSlotDialog.tsx` modalı entegre edildi.
- **3 İçerik Düzenleme Modunda Tam Odaklanma (Full Focus Mode):**
  - **1. Metin (Markdown):** `MarkdownEditor.tsx` üzerinde tam ekran, canlı kelime/karakter istatistiği, hızlı bloklar ve başlık düzenleme destekli Full Focus.
  - **2. Çizim & Şema (Canvas):** `DrawingEditor.tsx` üzerinde tam ekran tuval, ızgara kontrolü, zengin çizim araçları ve serbest SVG şema çizimi.
  - **3. Hiyerarşik Outline:** `OutlineEditor.tsx` üzerinde tam ekran madde ağacı, madde/alt madde yönetimi (`Tab`/`Shift+Tab`), sürükle-bırak ve durum döngüsü.
  - `NoteDetail.tsx` içerisinde Full Focus aktifken 3 mod arasında kesintisiz geçiş yapabilme, `Esc` ile odaktan çıkış ve `Ctrl+S` ile anında kaydetme sağlandı.
- **Sınırsız Not Versiyonlama & Geri Yükleme (Note Versioning):**
  - **Veritabanı Katmanı:** `note_versions` tablosu oluşturuldu (`version_id`, `note_id`, `user_id`, `version_number`, `title`, `content`, `date`, `tags`, `people`, `custom_fields`, `change_summary`, `created_at`).
  - **Otomatik Versiyon Kaydı:** Her not oluşturulduğunda otomatik olarak v1 versiyonu oluşturulur. Her düzenleme, alan güncellemesi, yorum ekleme/silme veya geri yükleme işleminde yeni bir versiyon numarası (`v2`, `v3`...) ile tüm geçmiş sınırsız olarak saklanır.
  - **Arayüz Entegrasyonu:** Not kartlarındaki 3 nokta (`...`) menüsüne ve not detay sayfasına **"Versiyon Geçmişi"** (`NoteVersionsDialog.tsx`) butonu eklendi.
  - **Karşılaştırma ve Geri Dönüş:** Geçmiş versiyonların listesi, kelime sayıları, değişiklik açıklamaları ve içerik önizlemeleri incelenebilir; **"vX Versiyonuna Geri Dön"** butonuyla not tek tıkla eski haline döndürülebilir.
- **Gömülü Markdown Not Yorumları (Embedded Note Comments):**
  - **Özel DB Alanı Olmadan Gömülü Yapı:** Veritabanında ayrı bir alan veya tablo açılmaksızın yorumlar doğrudan notun `content` (Markdown) alanı içinde özel bloklar olarak saklanır (`src/lib/comments.ts`).
  - **Arama & Tarih Filtreleme Uyumluluğu:** Yorumlar not içeriğinde yer aldığı için hem backend tarafında (`q` parametresi ile `ILIKE %kelime%`) hem de frontend arama/filtreleme motorunda otomatik olarak taranır ve arama sonuçlarına dahil edilir.
  - **Desteklenen Markdown Formatları:** Minimalist tasarımda `[bağlantı metni](url)` linkleri, `**kalın**`, `*italik*` ve çok satırlı paragraflar desteklenir.
  - **Yorum CRUD Yetenekleri:** Yorum ekleme, yerinde (inline) düzenleme ve silme fonksiyonları eklendi (`NoteCommentsSection.tsx`). Her yorum işlemi notun yeni bir versiyon kaydını otomatik olarak üretir.

---

### 📅 22 Ağustos 2026

- **Genel Dosya ve Belge Yükleme Desteği (PDF, TXT, MP4, MP3, DOCX, ZIP vb.):**
  - **Evrensel Yükleme Modalı:** Markdown editör araç çubuğuna ve `/` menüsüne `FileUploadDialog.tsx` bileşeni entegre edildi. Sürükle-bırak desteği ve dosya uzantısına göre dinamik ikon gösterimi sağlandı.
  - **Format İkonlu Markdown Bağlantıları:** Yüklenen dosyalar metin içerisine formatlarına uygun ikonlarla `[📄 dokuman.pdf](/api/files/:file_id)` veya `[🎬 video.mp4](/api/files/:file_id)` olarak eklenir.
  - **Yeni Sekmede Açılma & Güvenli İndirme:** Markdown içerisindeki bağlantılara tıklandığında `target="_blank" rel="noreferrer"` ile içeriğin yeni sekmede açılması sağlandı.
  - **Backend Çoklu MIME & Inline Dağıtım:** Sunucu tarafındaki `/upload` ve `/files/:file_id` endpoint'leri video, ses, doküman ve arşiv formatlarını destekleyecek dinamik `Content-Type` ve `Content-Disposition: inline` başlıklarıyla güçlendirildi (`5a2306e`).

- **Not Şifreleme ve Parola Koruması (Note Encryption):**
  - **Web Crypto API & Kriptografi Katmanı:** İstemci tarafında çalışan `src/lib/crypto.ts` modülü ile SHA-256 + 16-byte rastgele salt parola hashleme ve doğrulama motoru geliştirildi.
  - **Veritabanı & DDL Migrasyonu:** `notes` ve `note_versions` tablolarına `is_encrypted: boolean (default: false)` ve `password_hash: text` sütunları eklendi.
  - **3 Nokta & Detay Menü Eylemleri:** Not kartları ve detay sayfasında şifresiz notlar için **"Notu Şifrele"**, şifreli notlar için **"Şifreyi Yönet / Kaldır"** modalları (`EncryptNoteDialog.tsx`) bağlandı.
  - **Kilit Ekranı Koruması:** Şifrelenmiş notlarda parola girilip **"Kilidi Aç"** denilmedikçe ham metin, çizim, etiket ve gömülü yorumlar gizlenerek şık kilit ekranı gösterilir; istenildiğinde tek tıkla **"Yeniden Kilitle"** butonu sunulur.
  - **Kesintisiz Arama ve Takvim İndeksleme:** Şifrelenmiş notlar backend aramasında (`GET /notes?q=...`) ve takvim / tarih filtrelerinde listelenmeye devam eder (`5a2306e`).

- **Yorum Önizleme & Takvim Rozet Sayımları İyileştirmesi:**
  - `MarkdownView.tsx` içerisinde ham yorum blokları (`<!-- inkwell:comments:... -->`) tamamen gizlenerek sadeleştirildi.
  - `server.ts` içerisindeki `extractNoteDates` fonksiyonu ile yorum tarihleri de ayıklanarak dashboard takvim rozet sayımlarına ve gün filtrelerine dahil edildi (`2ad8f40`).

- **Yorum Ekleme Alanının İsteğe Bağlı Açılması (On-Demand Toggle):**
  - `NoteCommentsSection.tsx` içerisinde yeni yorum formu varsayılan olarak gizlendi.
  - Başlık çubuğundaki **"Yorum Ekle"** butonuyla açılan form, **"İptal"** veya başarılı gönderim sonrasında otomatik olarak kapanacak şekilde optimize edildi (`0ceeba4`).

- **İlişkili Notlar Yönlendirme ve Bağlantı Düzeltmesi:**
  - `NoteDetail.tsx` altındaki ilişkili not referans bağlantıları `/note/${rNote.slug || rNote.note_id}` formatına getirilerek kırık yönlendirme hatası giderildi (`0ceeba4`).

---

### 📅 28 Ağustos 2026

- **Notu Kes (Split Note) ve Notu Birleştir (Merge Note) Blok Yapısı:**
  - **Notu Kes Bloğu:** Editör araç çubuğuna ve `/split` slash menüsüne "Notu Kes" butonu eklendi. `<!-- inkwell:split-note -->` bloğu yerleştirilerek onaylandığında not ayrım yerinden iki bağımsız nota bölünür; ikinci bölüm yeni bir not olarak oluşturulur (`SplitNoteDialog.tsx`).
  - **Notu Birleştir Bloğu:** Editör araç çubuğuna ve `/merge` slash menüsüne "Notu Birleştir" butonu eklendi. Modal üzerinde aranabilir mevcut not listesi veya `[[Not Adı]]` wikilink referansları sunulur.
  - **Zengin Metadata Aktarımı:** Birleştirilen notun içeriğinin yanı sıra konumu, etiketleri, kişileri, oluşturulma tarihi ve dinamik alanları Markdown alıntı bloğuna formatlı olarak eklenir ve ardından birleştirilen not veritabanından güvenli bir şekilde silinir.

- **Global Not Filtreleme ve Pinleme Hatalarının Giderilmesi:**
  - **Tüm Notları Kapsayan Filtreleme:** Dashboard üzerindeki "Not Filtresi" (Tamamlanmamış görevler, tamamlanmış görevler, çizim içeren notlar, bağlantılı notlar vb.) yalnızca bugünün notlarına değil, sistemdeki tüm notlara uygulanacak şekilde revize edildi.
  - **Sabitlenmiş (Pinned) Not Kartı Yönlendirmesi:** Pin'lenen not kartlarına tıklandığında doğru `/note/:slug` veya `/note/:note_id` rotasına sorunsuz geçişi sağlandı.

---

### 📅 8 Eylül 2026 (Sola Sabit Menubar & 4. İçerik Modu Zihin Haritası)

- **Sola Sabit Modern Menubar Mimarisi (`AppMenubar.tsx`):**
  - Üst gezinme çubuğu (header/navbar) kaldırılarak sol tarafta `w-64 fixed left-0 top-0 bottom-0` sabit dikey menubar kurgulandı.
  - **Prominent "+ Yeni Not Ekle" Butonu:** Menü üzerinde dikkat çekici renk geçişine sahip doğrudan hızlı not oluşturma eylemi konumlandırıldı.
  - Navigasyon bağlantıları: *Bugün* (`/`), *Tüm Notlar* (`/notes`), *Ağ Grafiği* (`/graph`), *Harita* (`/map`), *Kanban* (`/kanban`), *Bildirimler* ve *Ayarlar*.
  - Alt kısıma tema seçici ve kullanıcı profili/çıkış menüsü entegre edildi.
  - Mobil cihazlarda kompakt üst çubuk ve akıcı slide-out drawer (Sheet) ile kusursuz responsive deneyim sağlandı.
  - `Dashboard.tsx`, `AllNotes.tsx`, `GraphView.tsx`, `MapView.tsx`, `KanbanPage.tsx`, `NoteDetail.tsx` ve `SettingsPage.tsx` sayfaları `lg:pl-64` düzenine uyarlandı (`2508dce`).

- **Temiz Yeni Not Ekleme Sayfası (`NewNotePage.tsx`):**
  - `/new` ve `/notes/new` rotalarında çalışan, temiz ve dikkat dağıtmayan tam ekran not oluşturma sayfası geliştirildi.
  - 4 içerik modu, başlık, tarih, konum, özel alanlar, şifreleme ve tam odak modu entegrasyonu sağlandı.

- **Dördüncü İçerik Düzenleme Modu: Zihin Haritası (Mindmap Engine):**
  - **`src/lib/mindmapParser.ts`:** Markdown hiyerarşisi (`#`, `##`, `-`) ve `MindmapNode` ağacı arasında kayıpsız iki yönlü ayrıştırıcı ve serileştirici geliştirildi. Renk kodları (`[blue]`, `[emerald]`, `[amber]` vb.) doğrudan markdown etiketleri olarak tutulur.
  - **`src/components/mindmap/MindmapEditor.tsx`:**
    - Dinamik Bézier bağlantılı etkileşimli SVG ağacı.
    - Alt ve kardeş dal ekleme/çıkarma, dal katlama/açma, satır içi metin düzenleme (inline editing).
    - Canlı renk paleti seçimi, tuval Pan & Zoom kontrolleri, merkeze hizalama ve SVG olarak dışa aktarma.
    - Canlı Markdown taslak sekmesi ile anlık metin düzenleme senkronizasyonu.
  - **`src/components/mindmap/MindmapViewer.tsx`:**
    - Not kartlarında (`NoteCard.tsx`), not detayında (`NoteDetail.tsx`) ve Markdown kod bloklarında (`MarkdownView.tsx`) zihin haritalarını canlı ve estetik olarak render eden görüntüleyici motoru.

---

### 📅 9 Eylül 2026 (Kesintisiz CTRL+S & Sürükle-Bırak Etiket/Konum/Kişi Entegrasyonu)

- **Sol Kenar Çubuğundan Notlara Sürükle-Bırak (Drag & Drop) Entegrasyonu:**
  - **Kenar Çubuğu Veri Aktarımı (`Sidebar.tsx`):** Sol kenar çubuğundaki etiketler (`#etiket`), kişiler (`@kişi`) ve konumlar (`📍 konum`) draggable hale getirilerek hem zengin JSON veri modeli (`application/json`) hem de doğrudan metin editörlerine bırakılabilen düz metin formatı (`text/plain`) ile donatıldı.
  - **Not Kartlarına Bırakma (`NoteCard.tsx`):**
    - Dashboard ve Tüm Notlar sayfalarındaki not kartlarının üzerine sürüklenen etiket, kişi veya konum bırakıldığında, görsel vurgu (ring & shadow) eşliğinde notun meta verileri (`tags`, `people`, `location_id`) ve içeriği otomatik güncellenir.
    - Arka uç `PUT /notes/:id` API isteği ile anında kaydedilir ve bildirim bildirimi (toast) görüntülenir.
  - **Not Detay Sayfası (`NoteDetail.tsx`):**
    - Düzenleme (Edit) modunda içeriğe ve metadata durumuna anlık ekleme yapılır.
    - Görüntüleme (View) modunda doğrudan API üzerinden not güncellenerek sayfa içeriği yenilenir.
  - **Yeni Not Ekle Sayfası (`NewNotePage.tsx`) & Hızlı Not Oluşturucu (`NoteComposer.tsx`):**
    - Sürüklenen etiketler veya kişiler taslak içeriğe otomatik eklenir; sürüklenen konumlar hem seçili konum olarak atanır hem de içerik gövdesine işlenir.

- **Tüm İçerik Modlarında Kesintisiz CTRL+S Desteği:**
  - **Düzenleme / Güncelleme Modu (`NoteDetail.tsx`):** Kullanıcı Markdown, Çizim, Outline veya Zihin Haritası (Mindmap) modlarından hangisinde olursa olsun, klavyeden `Ctrl+S` (veya Mac için `Cmd+S`) tuşladığında düzenleme oturumundan (`editing: true`) çıkılmaksızın tüm değişiklikler doğrudan veritabanına ve versiyon geçmişine kaydedilir.
  - **Yeni Not Ekleme Modu (`NewNotePage.tsx`):** Yeni not oluşturulurken ilk `Ctrl+S` ile not sisteme kaydedilir ve sayfa/odak bozulmadan sonraki `Ctrl+S` eylemleri mevcut notu güncellemeye devam eder; kullanıcının yazma akışı ve içerik modu kesintiye uğramaz.
  - **Editörler Arası Yakalama (`MarkdownEditor.tsx` & `NoteComposer.tsx`):** Metin alanı, başlık veya tuval odaklıyken tarayıcının varsayılan "Sayfayı Kaydet" diyaloğu engellenerek arka uç kayıt fonksiyonu tetiklenir.

---

### 📅 10 Eylül 2026 (React Hook Sırası Güvenliği & Stabilite İyileştirmesi)

- **React Error #310 (Hook Çağrı Sırası İhlali) & Tarih Formatlama Referans Düzeltmesi:**
  - `NoteDetail.tsx` içerisinde sayfa yükleme anında tetiklenen erken dönüş (`if (!note) return (...)`) koşulunun altında kalan durum hook'u (`isDragOver`) bileşenin en üst seviyesine taşındı.
  - Sürükle-bırak olay işleyicileri (`handleDragOver`, `handleDragLeave`, `handleDrop`) erken dönüşlerden önce tanımlanarak bileşenin yaşam döngüsü boyunca çağrılan Hook sayısının ve sırasının her render'da birebir tutarlı olması sağlandı.
  - `NoteDetail.tsx` tarih gösterge bloğundaki `formattedDate` referans hatası (`da7d574`) giderilerek `formatDisplayDatetime(note.date)` ile güvenli entegrasyonu sağlandı.
  - Yükleme esnasında kullanıcıya akıcı bir yükleniyor göstergesi sunuldu (`deaa6ae`).

---

### 📅 12 Eylül 2026 (Gelişmiş & Genişletilmiş Konum Seçici Modalı)

- **Büyük Boyutlu ve Modern Konum Seçici (`LocationPicker.tsx`):**
  - **Genişletilmiş Diyalog Alanı:** Notlara konum ekleme modalı `max-w-4xl w-[96vw]` boyutuna getirilerek `h-[380px]` - `h-[440px]` geniş ve ferah bir etkileşimli harita çalışma alanına kavuşturuldu.
  - **Canlı Lokasyon Arama & Otomatik Tamamlama (Autocomplete):**
    - Harita üzerinde global ve yerel mekan, sokak, mahalle ve şehir arama çubuğu entegre edildi (OpenStreetMap Nominatim geocoder).
    - Kullanıcı yazdıkça anlık açılır listede (dropdown) mekan adı ve tam adres önerileri listelenir.
    - Seçilen mekana harita üzerinde anında animasyonlu pan/zoom (`zoom: 16`) ile odaklanılır ve pin otomatik olarak konuma yerleştirilir.
  - **Otomatik Mekan Adı Belirleme ve Düzenleme:**
    - Arama sonucu seçildiğinde, haritaya tıklandığında veya pin sürüklendiğinde tersine coğrafi kodlama (Reverse Geocoding) ile bulunan mekan/adres adı otomatik olarak "Konum Adı" alanına yazılır.
    - Kullanıcı dilediği takdirde bu ismi özgürce düzenleyebilir (Örn: "Ev", "Kadıköy Starbucks", "Ofis").
- **5 Sekmeli Zengin Kenar Çubuğu Mimarisi (`Sidebar.tsx`):**
  - **4. Sekme: Sticker, İkon & Emoji Yönetimi:**
    - Kullanıcılar notlarına sık ekledikleri sticker, ikon ve emojileri özel isimleriyle ekleyebilir, güncelleyebilir ve silebilir.
    - Hızlı emoji seçim paleti (`QUICK_EMOJIS`: ⭐, 🔥, 🚀, ❤️, 🎉, 💡, ☕, 📌, ✅ vb.) ve serbest metin/simge girişi sunulur.
    - Sticker ve emojiler `item_groups` üzerinden klasörlenip gruplanabilir.
    - Anlık arama filtresi ile isim ve emoji içeriğine göre canlı arama yapılabilir.
    - Notlara sürükle-bırak yapıldığında emoji/simge metni doğrudan nota eklenir.
  - **5. Sekme: Anahtar Sözcükler & Cümle / Şablon Yönetimi (Maks. 120 Karakter):**
    - Kullanıcılar sık kullandıkları şablon cümleleri, anahtar sözcükleri ve kısa not kalıplarını kaydedebilir.
    - Canlı karakter sayacı (`X / 120`) ile 120 karakter sınırı güvenli bir şekilde denetlenir.
    - Cümleler klasörlenip gruplanabilir, düzenlenebilir, silinebilir ve tek tıklamayla panoya kopyalanabilir (`Copy`).
    - Anlık arama filtresi ile hem anahtar sözcük hem de cümle metni taranabilir.
    - Not kartlarına, detay sayfasına ve not oluşturucuya sürükle-bırak ile anında metin aktarımı sağlanır.
  - **Arka Uç CRUD Mimarisi:** `/stickers` ve `/phrases` RESTful uç noktaları ve `item_groups` tam entegrasyonu sağlandı.

---

### 📅 14 Eylül 2026 (Akıllı HTML'den Markdown'a Dönüştürücü & Bağlantı Yapıştırma Motoru)

- **Gelişmiş HTML-to-Markdown Dönüştürme Motoru (`src/lib/htmlToMarkdown.ts`):**
  - Web sayfalarından, harici zengin dökümanlardan veya panodan kopyalanan HTML içerikler not ekleme/düzenleme editörüne yapıştırıldığında anında temiz Github Flavored Markdown (GFM) sözdizimine dönüştürülür.
  - **Kapsamlı HTML Desteği:**
    - **Bağlantılar:** `<a>` etiketleri otomatik olarak `[bağlantı metni](url)` Markdown formatına çevrilir. Metinsiz veya URL ile aynı olan linkler sadeleştirilir.
    - **Metin Biçimlendirme:** `<b>`, `<strong>` -> `**kalın**`; `<i>`, `<em>` -> `*italik*`; `<s>`, `<del>`, `<strike>` -> `~~üstü çizili~~`.
    - **Başlıklar:** `<h1>`-`<h6>` etiketleri `#` - `######` Markdown başlık seviyelerine dönüştürülür.
    - **Listeler:** Sırasız listeler (`<ul>` -> `- `), sıralı listeler (`<ol>` -> `1. `, `2. `) ve etkileşimli kontrol kutuları (`<input type="checkbox">` -> `- [ ]`, `- [x]`) hiyerarşik olarak işlenir.
    - **Alıntılar:** `<blockquote>` etiketleri `> ` blok alıntılarına dönüştürülür.
    - **Kod Blokları:** `<code>` -> `` `kod` ``, `<pre><code>` -> ` ```lang ... ``` ` sözdizimi olarak korunur.
    - **Tablolar:** `<table>`, `<tr>`, `<th>`, `<td>` yapıları tam hizalanmış Markdown ızgara tablolarına (`| Başlık 1 | Başlık 2 |\n| --- | --- |`) dönüştürülür.
    - **Görseller:** `<img>` etiketleri `![alt](src)` Markdown etiketine dönüştürülür.
  - **Akıllı Bağlantı Giydirme (Smart Link Wrapping):**
    - Editörde herhangi bir metin seçiliyken panodan bir URL yapıştırıldığında, seçili metin korunarak doğrudan `[seçili metin](yapıştırılan_url)` Markdown bağlantı formatına büründürülür.
  - **Panodan Görsel Yükleme Uyumu:**
    - Panodan doğrudan kopyalanan görsel dosyaları veya ekran alıntıları algılandığında arka uç resim yükleme akışı (`uploadImage`) ve `![Görsel | 400w](url)` ekleme mekanizması sorunsuz korunur.
  - **Evrensel Editör Entegrasyonu (`MarkdownEditor.tsx`):**
    - Not Oluşturucu (`NoteComposer`), Hızlı Düzenleme (`NoteCard`), Tam Sayfa Yeni Not (`NewNotePage`) ve Not Detay (`NoteDetail`) ekranlarının tamamında tek tip akıllı yapıştırma deneyimi ve sonner bildirimleri (`toast`) sağlandı.

- **Liste ve Detay Görünümlerinde Çift Tıklama ile Doğrudan Düzenleme:**
  - `NoteCard.tsx`, `KanbanPage.tsx` ve `NoteDetail.tsx` bileşenlerine akıllı `onDoubleClick` dinleyicisi eklendi.
  - Not kartlarına, Kanban kartlarına veya Not Detay sayfasında başlığa ve not içeriğine çift tıklandığında (buton, link ve form kontrolleri hariç tutularak) doğrudan düzenleme modu anında açılır.

- **Not Detayında Doğrudan İlişkili Not / Kart Referansı Oluşturma (`NoteDetail.tsx`):**
  - "İlişkili Notlar & Kart Referansları" başlık alanına **"+ Yeni Referans Ekle"** butonu ve özel diyalog modalı eklendi.
  - Kullanıcı yeni not başlığını, tipini (Standart Not veya Kanban Kartı) ve içeriğini belirleyebilir. İçeriğe otomatik olarak `[[Mevcut Not Başlığı]]` wikilink referansı eklenerek çift yönlü bağlantı anında oluşturulur ve ilişkili notlar listesi canlı olarak güncellenir.

- **Zaman Çizelgesi (Timeline) Sayfası (`TimelinePage.tsx`):**
  - **Navigasyon:** Sol menü çubuğuna (`AppMenubar.tsx`) "Zaman Çizelgesi" (`/timeline`, `CalendarRange` ikonu) eklendi.
  - **Dinamik Haftalık Izgara & Genişletme Butonları:**
    - Varsayılan olarak bugünden geriye 3 ay ve ileriye 3 ay kapsayan haftalık satırlar oluşturulur.
    - **Üst Buton ("Önceki 3 Ayı Yükle"):** Tıklandıkça çizelgenin başına geçmiş 3 aylık ek haftaları ve notları dinamik olarak ekler (`-3 Ay`).
    - **Alt Buton ("Gelecek 3 Ayı Yükle"):** Tıklandıkça çizelgenin sonuna gelecek 3 aylık ek haftaları ve notları dinamik olarak ekler (`+3 Ay`).
  - **Hafta Numarası & Sabit Gün Başlıkları:** Her satırın sol başında ISO hafta numarası (`Hafta 37`, ay geçişlerinde ay başlığı rozeti) yer alır; sütun başlıklarında (Pazartesi - Pazar) gün isimleri üstte sabitlenir (`sticky`).
  - **Not Renklendirmesi & Adet Rozetleri:** Not içeren günler özel renk tonuyla vurgulanır ve üzerinde not adedi rozeti (`X Not`) ile not başlık önizlemeleri gösterilir.
  - **Bugüne Odaklanma:** "Bugün" butonu ile mevcut haftaya akıcı animasyonla (`scrollIntoView`) kaydırma sağlanır.
  - **Sağ Kenar Çubuğunda Pinli Notlar:** Sabitlenmiş notlar sağ panelde listelenir ve **sürükle-bırak (Drag & Drop)** ile serbestçe sıralanabilir. Sıralama kullanıcının tarayıcısında (`localStorage`) kalıcı olarak saklanır.

---

## 6. Dağıtım ve DevOps Yapılandırması

Inkwell V2, Docker konteyner mimarisi ile Coolify veya herhangi bir Docker Host üzerinde sıfır kesintiyle çalışacak şekilde yapılandırılmıştır.

```dockerfile
# Multi-Stage Production Build
FROM node:20-alpine AS builder
WORKDIR /app
COPY package*.json ./
RUN npm ci
COPY . .
RUN npm run build

FROM node:20-alpine AS runner
WORKDIR /app
ENV NODE_ENV=production
ENV PORT=3000
ENV DATA_DIR=/data
COPY package*.json ./
RUN npm ci --only=production
COPY --from=builder /app/dist ./dist
COPY --from=builder /app/server.ts ./
COPY --from=builder /app/src/db ./src/db
EXPOSE 3000
CMD ["npm", "start"]
```

### Ortam Değişkenleri (Environment Variables)
- `PORT`: Sunucu çalışma portu (Varsayılan: `3000`).
- `DATA_DIR`: Kalıcı dosya ve PGlite veritabanı depolama dizini (Varsayılan: `/data`).
  - **PGlite tek süreçlidir:** Aynı veri klasörünü iki sunucu aynı anda açarsa veritabanı bozulur (yeni konteyner eskisi kapanmadan başlatılan yayınlarda olur). Bu yüzden sunucu klasöre `inkwell-db.lock` kilidini koyar ve 5 sn'de bir tazeler; yeni sunucu eskisi kapanana (SIGTERM ile kilidi bırakır) ya da kilit 45 sn tazelenmeyene kadar veritabanını açmaz. Beklerken `/api/health` `200 {"status":"starting"}` döner (yayın eski konteyneri kapatabilsin), diğer API çağrıları `503` alır. Veritabanı açılamazsa `/api/health` `503` ile nedenini yazar. Birden fazla kopya ya da kesintisiz yayın gerekiyorsa `DATABASE_URL` ile ayrı bir PostgreSQL kullanın.
  - **Bozulan PGlite'ı onarma** (`PANIC: could not locate a valid checkpoint record`, `/api/health` "veri klasörü bozulmuş olabilir" der): uygulamayı `INKWELL_DB_MAINTENANCE=1` ile başlatın (sunucu açılır ama veritabanına dokunmaz), konteyner terminalinde `node scripts/pglite-resetwal.mjs /app/.data/pgdb` çalıştırın, değişkeni kaldırıp yeniden başlatın. Betik önce klasörün kopyasını alır (`pgdb.before-repair-…`), `pg_resetwal -f` gibi yeni bir kontrol noktası yazar, indeksleri yeniden kurar ve tablo satır sayılarını yazar. Yalnızca bozulan günlükte (WAL) kalmış son değişiklikler kaybolur.
- `DATABASE_URL`: Harici PostgreSQL bağlantı adresi (`postgresql://user:pass@host:5432/db`).
- `JWT_SECRET`: Güvenli oturum token imzalama anahtarı.
- `GOOGLE_MAPS_PLATFORM_KEY`: Google Haritalar anahtarı (Maps JavaScript API ve yer araması için Geocoding API açık olmalı; anahtarı site adresiyle sınırlayın). Derlemede ya da çalışırken verilebilir. Yoksa haritalar yalnızca bakmak için gömülü Google haritası olarak açılır.
- `LINK_CHECKS`: `off` verilirse notlardaki bağlantılar arka planda denetlenmez.
- `GEMINI_API_KEY`: (Opsiyonel) Google Gemini Yapay Zeka anlamsal arama ve özetleme anahtarı.
- `OPENAI_API_KEY`: (Opsiyonel) Sunucu genelinde OpenAI anahtarı; `OPENAI_MODEL`, `OPENAI_EMBED_MODEL`, `OPENAI_TRANSCRIBE_MODEL`, `OPENAI_BASE_URL` ile ayarlanır. `AI_PROVIDER=openai` ile seçilir (Gemini anahtarı yoksa kendiliğinden seçilir).
- `INKWELL_PGVECTOR`: (Opsiyonel) `off` verilirse Postgres'te pgvector kullanılmaz.
- `IYZICO_API_KEY`, `IYZICO_SECRET_KEY`: iyzico anahtarları (test için `sandbox-` ile başlayanlar). `IYZICO_BASE_URL` varsayılan olarak sandbox'tır; canlıda `https://api.iyzipay.com` verilmelidir.
- `PUBLIC_BASE_URL`: (Opsiyonel) iyzico'nun ödeme sonrası döneceği adresin kökü (örn. `https://app.ornek.com`); verilmezse isteğin geldiği adres kullanılır.
- `INKWELL_ADMIN_EMAILS`: Yönetim panelini kullanabilecek ek e-postalar (virgülle ayrılmış). Kalıcı yöneticiler veritabanındadır: `UPDATE users SET is_admin = true WHERE email = '…'`. `is_admin` hiçbir API ucundan değiştirilemez.

---

*Belge son güncelleme tarihi: 14 Eylül 2026*
