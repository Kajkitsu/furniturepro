# FurniturePro v2.0 — Profesjonalne Planowanie Mebli

## 🎯 Opis projektu

FurniturePro to kompletna aplikacja webowa CAD-like do projektowania mebli mieszkaniowych z pełnym procesem produkcyjnym. Umożliwia projektowanie wielu mebli jednocześnie, edycję szczegółową każdego elementu, wizualizację 3D z interaktywnym zaznaczaniem, oraz generowanie listy formatek do zamówienia w eksporcie CSV zgodnym z formatem PRO100.

**Nie jest to wizualizator** — to realne narzędzie do przygotowania danych produkcyjnych.

---

## ✨ Zaimplementowane funkcjonalności

### Projektowanie mebli
- ✅ **Wiele mebli jednocześnie** — karty jak w przeglądarce, przełączanie bez utraty zmian
- ✅ **Zmiana kolejności mebli** — przeciągnij mebel na liście po lewej; zakładki idą za listą. Pozycja na liście to numer mebla w nazwach formatek
- ✅ **6 typów mebli**: szafka z półkami, szafka z regałem (szafka na otwartym regale), szafka nocna (wnęka nad szufladą), półka naścienna, komoda z szufladami, pojedyncza płyta
- ✅ **Duplikowanie mebla** jednym kliknięciem
- ✅ **Blokowanie mebla** przed przypadkową edycją
- ✅ **Grupowanie w projekty** z nazwą projektu i pomieszczenia
- ✅ **Automatyczny generator bryły** na podstawie parametrów bazowych

### Generator bryły
- ✅ Parametryzowalne: nazwa, wymiary, typ, materiał, kolor, obrzeża
- ✅ Konfigurowalna liczba półek i sekcji
- ✅ Opcjonalne plecy (HDF 3mm lub płyta 18mm)
- ✅ Opcjonalna maskownica dolna z konfiguracją wysokości
- ✅ Plecy HDF mniejsze od obrysu korpusu (domyślnie 2 mm z każdej krawędzi, parametr)
- ✅ Półki w szafce z drzwiami domyślnie cofnięte 10 mm od czoła korpusu
- ✅ Stały odstęp 1 mm między tyłem drzwi a czołem korpusu (odbojniki)
- ✅ Opcjonalne maskownice boczne (lewa / prawa / obie) w szafce, regale i komodzie — na pełną głębokość, korpus mieści się między nimi

### Szafka: przegroda pionowa i drzwi asymetryczne
- ✅ **Przegroda pionowa** (brak / na środku / w podanym miejscu) dzieli wnętrze na lewą i prawą komorę; stoi między dołem a górą korpusu, od czoła do pleców
- ✅ Półki osobno dla każdej komory (liczba dla lewej i dla prawej)
- ✅ **Drzwi asymetryczne**: przy dwóch drzwiach można podać szerokość lewych, prawe dostają resztę; bez podanej szerokości drzwi są równe, a przy przegrodzie schodzą się w jej osi
- ✅ Działa także w „Szafce z regałem"

### Szafka z regałem
- ✅ Dwa korpusy jeden na drugim, opakowane razem w maskownice boczne i dolną: zwykła szafka z drzwiami stoi na otwartym regale na elementy ozdobne
- ✅ **Regał** ma własne boki, dół, górę i plecy z płyty w kolorze mebla; jest na pełną głębokość i **równo z licem maskownic**
- ✅ **Szafka** to kompletny korpus (boki, dół, góra, półki, plecy HDF / płyta / brak), cofnięty 19 mm za lico pod drzwi; drzwi zakrywają tylko szafkę
- ✅ Parametry: wysokość całego mebla i wysokość regału w świetle; wysokość korpusu szafki wynika z różnicy i jest pokazana w formularzu i panelu
- ✅ Stałe w tym typie (pokazane, ale wyszarzone): maskownice boczne „Obie”, maskownica dolna, drzwi; maskownica górna, półki, liczba drzwi i luzy do wyboru
- ✅ Walidacja: regał niższy niż 50 mm w świetle albo zostawiający na wnętrze szafki mniej niż 150 mm

### Szafka nocna
- ✅ Otwarta wnęka u góry, pod nią jedna szuflada; między nimi stały wieniec środkowy
- ✅ Czoło szuflady **wpuszczane**: siedzi między bokami, nad dołem korpusu i pod wieńcem środkowym, równo z licem — wnęka i czoło leżą w jednej płaszczyźnie (fugi 2 mm dookoła, do ustawienia)
- ✅ Parametry: wysokość czoła szuflady i luz na prowadnicę; wysokość wnęki wynika z reszty. Skrzynka i prowadnica dobierane jak w komodzie
- ✅ Plecy domyślnie z płyty w kolorze mebla (wnęka jest otwarta), do zmiany na HDF lub brak; opcjonalne półki we wnęce, cokół i maskownice
- ✅ Walidacja: szafka za płytka na prowadnicę, za wąska na szufladę, czoło za wysokie (wnęka poniżej 50 mm) lub za niskie

### Komoda z szufladami
- ✅ Korpus jak w szafce (plecy, cokół, maskownice), czoła **nakładane** z tymi samymi fugami co drzwi (2 mm od krawędzi, 3 mm między czołami, 1 mm od czoła korpusu)
- ✅ Równy podział wysokości na czoła — parametrem jest liczba szuflad
- ✅ Prowadnice **kulkowe boczne**: luz na stronę jako parametr (domyślnie 13 mm), długość dobierana automatycznie z szeregu 250–600 mm tak, by za skrzynką zostało min. 10 mm
- ✅ Skrzynka 4-ściankowa (boki, przód, tył) z czołem przykręcanym, dno z płyty między ściankami; jedna wysokość skrzynki dla wszystkich szuflad (pełne cm, 15 mm luzu pod i 20 mm nad)
- ✅ Panel pokazuje wymiar czoła, skrzynki i dobrane prowadnice; długość prowadnicy trafia do notatki boków szuflad na liście formatek
- ✅ Walidacja: komoda za płytka na prowadnice, za wąska, za dużo szuflad, zbyt niska skrzynka
- ✅ Prowadnice są rysowane w 3D w dobranej długości (trzy człony teleskopowe w szczelinie między skrzynką a bokiem korpusu); to okucia, nie formatki — nie trafiają na listę cięcia
- ✅ Przycisk „Otwórz drzwi i szuflady” wysuwa szuflady schodkowo: dolna na pełny wysuw prowadnicy (= jej długość), górna na 40 %

### Wymiary formatek
- ✅ Każdy wymiar w aplikacji to wymiar **gotowej formatki, razem z obrzeżem** — taki, jakiego oczekuje meble.pl („dla oklejonej formatki jest to rozmiar z obrzeżem"). Taki sam trafia na listę formatek i do pliku rozkroju
- ✅ Grubości obrzeża się nie ustawia i nigdzie się jej nie odejmuje — uwzględnia ją usługa rozkroju
- ✅ Odsunięcie elementów od tyłu mebla
- ✅ Automatyczne numerowanie elementów

### Edycja szczegółowa
- ✅ Edycja każdego elementu osobno (wymiary, pozycja, materiał)
- ✅ Obrzeża na poszczególnych krawędziach (przód, tył, lewo, prawo)
- ✅ Obrzeże zawsze w kolorze płyty — przy krawędzi wybiera się tylko, czy jest oklejona
- ✅ Dodawanie / usuwanie półek
- ✅ Usuwanie wybranych elementów
- ✅ Zmiana materiału pojedynczego elementu (kolor formatki to zawsze kolor jej materiału)
- ✅ Włączanie / wyłączanie pleców
- ✅ Zmiana materiału pleców
- ✅ Przebudowa mebla po zmianie parametrów strukturalnych
- ✅ Usłojenie (wzdłuż / brak)
- ✅ Notatki technologiczne per element

### Wizualizacja 3D
- ✅ **Three.js** z pełnym widokiem 3D
- ✅ **OrbitControls** — orbitowanie kamerą, zoom, pan
- ✅ **Zaznaczanie elementu kliknięciem** w 3D (raycasting)
- ✅ Podświetlanie zaznaczonego elementu (outline)
- ✅ Panel właściwości zaznaczonego elementu
- ✅ Preset widoków: perspektywa, przód, góra, bok
- ✅ **Exploded view** — rozstrzelony widok mebla
- ✅ Ukrywanie / pokazywanie elementów
- ✅ Ukrywanie / pokazywanie pleców
- ✅ Siatka pomocnicza (toggle)
- ✅ Numerowanie elementów (toggle etykiet)
- ✅ Dopasowanie kamery (fit view)
- ✅ Cienie i oświetlenie studyjne
- ✅ Krawędzie elementów w widoku 3D
- ✅ Kolory płyt widoczne na elementach

### Edycja w widoku 3D
- ✅ **Menu kontekstowe** — prawy klik na elemencie (także na liście elementów) lub w tło; przeciągnięcie prawym przyciskiem nadal przesuwa kamerę
- ✅ **Przesuń (M)** — strzałki osi X/Y/Z ciągnięte myszą, skok 1 mm (Shift = 10 mm)
- ✅ **Zmień rozmiar (S)** — uchwyty na krawędziach; wymiar przyciąga do pełnych centymetrów (Shift = 1 mm), przeciwna strona stoi w miejscu (Ctrl = symetrycznie)
- ✅ **Kolizje na czerwono** — elementy, które na siebie nachodzą, są malowane na czerwono, także na żywo w trakcie przeciągania; sprawdzane są też drzwi i przegrody. Liczy się każde nachodzenie, także o 1 mm (błąd podaje, o ile)
- ✅ Ostrzeżenie, gdy element wystaje poza obrys mebla (np. za długie drzwi, które nie mają się z czym zderzyć)
- ✅ **Krawędzie bez obrzeża** pokazują przekrój płyty wiórowej w rzeczywistej skali, więc od razu widać, co nie jest oklejone
- ✅ **Podziel płytę (C)** — płaszczyzna cięcia, pozycja, szczelina, opcjonalne oklejenie krawędzi cięcia; podział jest widoczny jako szew, a w widoku rozstrzelonym części się rozsuwają
- ✅ **Połącz części** — odwrotność podziału
- ✅ **Miara (U)** — dwa kliknięcia w narożnik, krawędź lub płaszczyznę; kursor przyciąga do narożników i krawędzi, wynik co do milimetra z rozbiciem na X / Y / Z. Dwie równoległe krawędzie dają odległość między krawędziami, krawędź i płaszczyzna — odległość prostopadłą
- ✅ Panel narzędzia pokazuje każdą wartość **przed i po** (`było → jest`, Δ) i pozwala wpisać ją ręcznie
- ✅ Duplikowanie elementu, „Dodaj półkę na tej wysokości”, szybka zmiana obrzeży i materiału

### Dwa etapy definicji mebla
- ✅ **Etap 1 — Parametry**: zmiana parametru mebla przebudowuje wszystkie elementy
- ✅ **Etap 2 — Dostrajanie**: zaczyna się przy pierwszej ręcznej zmianie elementu (albo przyciskiem); parametry mebla są wtedy zablokowane, żeby przebudowa nie skasowała ręcznych zmian
- ✅ **Reset do parametrów** — odbudowuje mebel z parametrów i wraca do etapu 1 (da się cofnąć przez Ctrl+Z)
- ✅ Lista mebli, pasek stanu i panel pokazują **wymiar zewnętrzny** mebla (obrys wszystkich widocznych płyt), a nie parametry, z których powstał — po ręcznym dostrojeniu te dwa mogą się różnić; parametry są w podpowiedzi

### Nazwy formatek (meble.pl, limit 20 znaków)
- ✅ Każda formatka ma nazwę `nr mebla / nr elementu / MEBEL / ELEMENT`, np. `17/3/PRZEDS/BOKL` — ta nazwa trafia do pliku rozkroju, a więc na wyciętą płytę
- ✅ Nazwę widać przed eksportem: kolumna „Nazwa formatki" w oknie „Formatki", wiersz w panelu elementu (z licznikiem znaków), skrót na liście elementów, etykiety 3D (`3 BOKL`) i menu kontekstowe
- ✅ **Nazwa mebla: najwyżej 6 liter i cyfr** (spacje, `_`, `-` się nie liczą). Dłuższej nie da się wpisać; meble ze starszych projektów dostają ostrzeżenie, a do czasu zmiany nazwy w formatkach jest jej pierwsze 6 znaków
- ✅ Nazwa elementu jest skracana słowami, a nie ucinana: Bok lewy → `BOKL`, Maskownica górna → `MASKG`, Szuflada 2 - bok L → `SZ2BOKL`, Czoło szuflady 2 → `CZOLO2`, Regał - bok prawy → `REGBOKP`
- ✅ Numer mebla to jego pozycja na liście mebli (także przy eksporcie jednego mebla), numer elementu to numer z listy elementów — nie zmienia się, gdy inna płyta zostanie ukryta lub usunięta
- ✅ Przy „Agreguj identyczne" wiersz nosi nazwę pierwszej formatki, a `+N` pokazuje pozostałe

### Lista formatek
- ✅ Generowanie listy dla jednego mebla lub wszystkich
- ✅ Agregacja identycznych elementów
- ✅ Widok bez agregacji
- ✅ Pełna tabela z wszystkimi danymi produkcyjnymi
- ✅ Podsumowanie materiałów (powierzchnia płyt w m²)
- ✅ Podsumowanie obrzeży (długość w metrach)
- ✅ Szacowanie kosztu materiału

### Słoje a szerokość arkusza (rozkrój meble.pl)
- ✅ Płyta ma pole **Słoje** (Materiały → Płyty) — zaznaczone dla dekorów drewnianych (domyślnie Dąb Charleston i Dąb Corbridge)
- ✅ Formatka z takiej płyty może mieć najwyżej **2000 mm w poprzek słojów** — inaczej meble.pl odrzuca import
- ✅ Gdy szerokość formatki przekracza 2000 mm, lista formatek i plik rozkroju **zamieniają długość z szerokością** (razem z kolumnami oklejania), więc słoje biegną wzdłuż dłuższego boku
- ✅ Opcja przy formatce „Zamiana dł./szer.": Auto (powyżej 2000 mm) / Zawsze zamieniaj / Nie zamieniaj
- ✅ Widok „Formatki": żółte ostrzeżenie i oznaczone wiersze dla zamienionych formatek, czerwone dla tych, których nie da się wyciąć (ponad 2000 mm w poprzek słojów mimo ustawień)
- ✅ Płyty bez słojów i formatki z usłojeniem „N" eksportują się jak dotąd

### Eksport CSV PRO100
- ✅ Format zgodny z PRO100 (separator `;`)
- ✅ 22 kolumny wg specyfikacji
- ✅ BOM UTF-8 dla polskich znaków
- ✅ Obrzeża: istnienie i kod per krawędź (kolumny grubości zostają puste)
- ✅ Kod materiału, usłojenie, info 1/2
- ✅ Eksport jednego mebla lub całego projektu

### Zarządzanie projektem
- ✅ **Zapis do JSON** — pełny eksport projektu razem z listą materiałów (także zmienionych wbudowanych)
- ✅ **Import z JSON** — przywracanie projektu
- ✅ **Autosave** do localStorage
- ✅ **Undo / Redo** (do 80 kroków)
- ✅ Skróty klawiaturowe (Ctrl+Z, Ctrl+Y, Ctrl+S, Ctrl+N, Delete, Escape, F)
- ✅ Wersjonowanie mebla (auto-inkrementacja przy zmianach)

### Presety materiałów i obrzeży
- ✅ Predefiniowane materiały (laminaty, HDF)
- ✅ **Zmiana materiału aktualizuje wszystkie płyty**: kolor, nazwa i kod są czytane z materiału, więc zmiana w oknie „Materiały" od razu widać w 3D, na listach i w formatkach. Zmiana grubości płyty przebudowuje meble w etapie „Parametry", a w meblach dostrojonych ręcznie zmienia grubość płyt (do sprawdzenia)
- ✅ Zmiany materiałów można cofnąć (Ctrl+Z) i zapisują się w projekcie oraz autozapisie
- ✅ Obrzeże nie jest osobną listą: ma zawsze kolor płyty
- ✅ Ceny za m² i za metr bieżący
- ✅ Szybki wybór z dropdowna

### Walidacje
- ✅ Blokowanie niemożliwych wymiarów (min/max)
- ✅ Błąd „Kolizja 3D" przy każdym nachodzeniu elementów na siebie (od 0,05 mm), z podaną głębokością
- ✅ Ostrzeżenie o szczelinie poniżej 10 mm między płytami, które stoją naprzeciw siebie (np. wstawiona ręcznie płyta niedociągnięta do sąsiedniej). Nie dotyczy drzwi, szuflad, pleców HDF i szczeliny po narzędziu „Podziel płytę"
- ✅ Ostrzeganie gdy półka nie mieści się w bryle
- ✅ Ostrzeganie przy zbyt niskim czole szuflady
- ✅ Ostrzeganie przy ekstremalnych wymiarach

---

## 🏗️ Architektura

### Struktura plików
```
FurniturePro/
├── index.html                 # Główny plik — shell aplikacji + modale
├── css/
│   └── app.css               # Design system (CSS custom properties)
├── js/
│   ├── store.js              # State management z undo/redo
│   ├── labels.js             # Nazwy formatek (limit 20 znaków), limit nazwy mebla, numery elementów
│   ├── models.js             # Modele danych, generatory brył, walidacja
│   ├── element-ops.js        # Operacje na elementach: rozmiar, podział, łączenie, duplikat
│   ├── viewport.js           # Silnik 3D (Three.js + OrbitControls)
│   ├── measure.js            # Narzędzie „Miara”: odległości między narożnikami, krawędziami i płaszczyznami
│   ├── gizmo.js              # Narzędzia 3D: przesuń / rozmiar / podziel + panel wartości
│   ├── export.js             # System formatek, CSV PRO100, podsumowania
│   ├── ui.js                 # Renderowanie paneli UI
│   ├── contextmenu.js        # Menu kontekstowe elementu i tła
│   └── app.js                # Main entry point, binding, inicjalizacja
├── example_export.csv         # Przykładowy eksport CSV PRO100
└── README.md                  # Dokumentacja
```

### Model danych

#### Project
```
{ name, room, createdAt }
```

#### Furniture
```
{ id, name, type, width, height, depth, materialId, thickness,
  hasBack, backMaterial, backOffset, hasBaseboard, baseboardHeight,
  shelfCount, drawerCount, elements[], brackets[], locked, version, createdAt }
```

#### Element
```
{ id, name, type, length, width, thickness, x, y, z,
  materialId, edges { front, back, left, right },
  grain, visible, deleted, locked, notes, elementNumber }
```

#### Edge (per krawędź)
```
{ has: boolean }
```

#### Material
```
{ id, name, thickness, color, code, type, grain }
```


### Typy mebli
| Typ | Opis | Generator |
|-----|------|-----------|
| `cabinet` | Szafka z półkami | `Models.generateCabinet()` |
| `shelf` | Półka naścienna | `Models.generateShelf()` |
| `niche_cabinet` | Szafka z regałem | `Models.generateNicheCabinet()` |
| `drawer_unit` | Komoda z szufladami | `Models.generateDrawerUnit()` |
| `nightstand` | Szafka nocna | `Models.generateNightstand()` |
| `panel` | Pojedyncza płyta | `Models.generatePanel()` |

---

## 📋 Ścieżki funkcjonalne (URI)

| Funkcja | Ścieżka | Opis |
|---------|---------|------|
| Aplikacja główna | `index.html` | Pełny interfejs CAD z 3D |
| Przykładowy CSV | `example_export.csv` | Wzorcowy eksport PRO100 |

---

## 🎮 Skróty klawiaturowe

| Skrót | Akcja |
|-------|-------|
| `Ctrl+Z` | Cofnij |
| `Ctrl+Y` | Ponów |
| `Ctrl+S` | Zapisz projekt JSON |
| `Ctrl+N` | Nowy mebel |
| `Delete` | Usuń zaznaczony element |
| `Escape` | Zamknij menu / przerwij przeciąganie / wyłącz narzędzie / odznacz |
| `M` | Narzędzie: przesuń element |
| `S` | Narzędzie: zmień rozmiar elementu |
| `C` | Narzędzie: podziel płytę (`Enter` wykonuje cięcie) |
| `U` | Narzędzie: miara |
| `Prawy klik` | Menu kontekstowe elementu lub tła |
| `F` | Dopasuj widok kamery |
| `Podwójne kliknięcie` | Dopasuj widok |

---

## 📊 Format CSV PRO100

### Kolumny
```
Typ pola; Nazwa elementu; Nazwa płyty; Długość; Szerokość; Ilość;
Okleina przód - czy istnieje; Okleina tył - czy istnieje;
Okleina lewo - czy istnieje; Okleina prawo - czy istnieje;
Okleina przód - grubość; Okleina tył - grubość;
Okleina lewo - grubość; Okleina prawo - grubość;
Okleina przód - Kod; Okleina tył - Kod;
Okleina lewo - Kod; Okleina prawo - Kod;
Kod materiału; Usłojenie; Info 1; Info 2
```

### Reguły
- Separator: `;` (średnik)
- Kodowanie: UTF-8 z BOM
- Grubość płyty w nazwie materiału: `Biały 18mm`, `HDF Biały 3mm`
- Kody materiałów: `LAM_BIALY_18`, `HDF_BIALY_3`
- Obrzeża: `1`/`0` dla istnienia, kod; grubość pusta (wymiary są wymiarami gotowymi)
- Usłojenie: `R` (wzdłuż) lub `N` (brak)
- Info 1: nazwa mebla, Info 2: pomieszczenie

---

## 🔧 Predefiniowane materiały

### Płyty
| Nazwa | Grubość | Kod |
|-------|---------|-----|
| EGGER W960 SM Biały klasyczny | 18 | LAM_BIALY_18 |
| EGGER H3154 ST36 Dąb Charleston (słoje) | 18 | LAM_DAB_CRAFT_18 |
| EGGER H3395 ST12 Dąb Corbridge (słoje) | 18 | LAM_DAB_SONOMA_18 |
| Czarny 18mm | 18 | LAM_CZARNY_18 |
| HDF Biały 3mm | 3 | HDF_BIALY_3 |
| HDF Czarny 3mm | 3 | HDF_CZARNY_3 |
| Jodla zielona 18mm | 18 | GREEN |

### Obrzeża
Obrzeże zawsze odpowiada płycie i ma jej kolor. Na liście formatek i w podsumowaniu jest więc jeden wiersz obrzeża na materiał. Grubości obrzeża aplikacja nie zna: wymiary formatek podaje się z obrzeżem.

Projekty zapisane wcześniej są przy wczytaniu upraszczane: z osobnego obrzeża na każdej krawędzi zostaje tylko informacja, czy krawędź jest oklejona, a kopia koloru przy formatce i grubość obrzeża przy materiale są pomijane.

Lista domyślna jest w `js/store.js` (`MATERIALS`).

---

## 🚀 Uruchomienie

1. Otwórz `index.html` w nowoczesnej przeglądarce (Chrome, Firefox, Edge)
2. Kliknij "Nowy mebel" lub użyj przycisków szybkiego dodawania
3. Wypełnij formularz parametrów i kliknij "Utwórz mebel"
4. Klikaj elementy w 3D aby je edytować
5. Użyj "Formatki" aby zobaczyć listę formatek
6. Użyj "Eksport CSV" aby pobrać plik dla PRO100

---

## 📈 Planowane rozszerzenia

### W kolejnych iteracjach
- [ ] Biblioteka gotowych modułów meblowych
- [ ] Podgląd techniczny 2D (widoki płaskie)
- [ ] System mocowań z wizualizacją 3D
- [ ] Drag & drop elementów w 3D
- [ ] Optymalizacja rozkroju (nesting)
- [ ] Tryb pomieszczenia (rzut pomieszczeń z meblami)
- [ ] Import z pliku CSV PRO100
- [ ] Eksport do PDF z rysunkami technicznymi
- [ ] Obsługa drzwi i frontów
- [ ] System zawiasów i uchwytów
- [ ] Filtrowanie po typie, materiale, kolorze
- [ ] Wersjonowanie mebli z historią

### Architektura rozszerzalna
Dodawanie nowego typu mebla wymaga jedynie:
1. Nowego generatora w `js/models.js`
2. Opcji w formularzu w `index.html`
3. Wpisu w `js/app.js` → `createFurnitureFromForm()`

---

## 🛠️ Technologie

| Warstwa | Technologia |
|---------|-------------|
| 3D Engine | Three.js r150 + OrbitControls |
| UI | Vanilla JavaScript (no framework) |
| State | Custom store z undo/redo |
| Styling | CSS Custom Properties, Inter font |
| Ikony | Font Awesome 6.5 |
| Export | CSV PRO100, JSON |
| Persistence | localStorage (autosave) |

---

**Uwaga**: Projekt jest w pełni funkcjonalny i gotowy do użycia. Architektura modułowa umożliwia łatwą rozbudowę o nowe typy mebli, materiały i funkcjonalności.
