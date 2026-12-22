# HyperSonic — przekaz strony produktowej

## Kierunek

Mówimy do osób, które budują aplikacje i agentów AI. Chcemy, żeby po jednej wizycie umiały wyjaśnić, co daje im osobna baza do pamięci AI.

**Zapisz teraz. Połącz, gdy poznasz kontekst.**

To zdanie prowadzi całą stronę. Najpierw pokazujemy zwykłe pytanie, które człowiek rozumie bez znajomości numeru klienta. Potem odsłaniamy, jak baza dochodzi do odpowiedzi. Poniżej znajduje się proponowana treść w kolejności przewijania. Kursywą oznaczono wskazówki do projektu.

## 01 / Pierwszy ekran

HyperSonic

# Baza danych stworzona dla pamięci AI

Zapamiętaj rozmowę dziś. Za miesiąc zapytaj o ustalenia własnymi słowami. HyperSonic odnajdzie wiadomości, dzięki którym Twoja AI przypomni Ci, co się zmieniło.

**Zobacz, jak AI przypomina sobie Martę ↓**

*Obok tekstu wykorzystujemy istniejącą animację grafu. Z gęstej sieci wyłaniają się trzy podpisy „Marta”, „Atlas” i „oferta”. Te same słowa wracają w rozmowie. Na telefonie pytanie otwiera kolejny ekran.*

## 02 / Demonstracja

## Pamiętasz Martę?

*Najpierw pokaż dwie krótkie wiadomości. Potem otwórz nową rozmowę. W poprzedniej wersji historii brakowało momentu zapamiętania.*

**12 marca · E-mail od Marty**  
„W projekcie Atlas wysyłaj oferty bezpośrednio do mnie.”

**8 maja · Czat z Martą**  
„Od dziś wszystkie oferty dla Atlasu wysyłaj do Ewy.”

**Miesiąc później · Nowa rozmowa**

**Ty** · Kto teraz dostaje wyceny w projekcie Atlas?

**AI** · Ewa. Wcześniej oferty trafiały do Marty. Marta zmieniła to 8 maja.

**Pokaż obie wiadomości**

*Po rozwinięciu pokazujemy dwa fikcyjne źródła. Przełącznik „Marzec / Maj” zmienia odpowiedź na pytanie „Komu wysłać ofertę?”. Oba źródła pozostają widoczne na osi czasu.*

| Kiedy zapisano | Źródło | Słowa Marty | Odpowiedź na ten dzień |
| --- | --- | --- | --- |
| 12 marca | E-mail o projekcie Atlas | „W projekcie Atlas wysyłaj oferty bezpośrednio do mnie.” | Marcie |
| 8 maja | Rozmowa o projekcie Atlas | „Od dziś wszystkie oferty dla Atlasu wysyłaj do Ewy.” | Ewie |

*Podpis pod przykładem*

Pytasz o „wyceny”. Marta pisała o „ofertach”. HyperSonic odnajduje obie wiadomości po ich znaczeniu i wspólnym projekcie. Twoja AI korzysta z nich, żeby odpowiedzieć.

## 03 / Główny wyróżnik

## Zapisz teraz. Połącz, gdy poznasz kontekst.

W poczcie widnieje „Marta Nowak”. Na czacie „Marta N.”. W notatkach ze spotkania po prostu „Marta”.

Możesz zapisać wszystkie trzy wzmianki osobno. Nie musisz od razu nadawać im wspólnego ID.

*Interakcja „Połącz po adresie e-mail”*

Poczta i czat mają ten sam adres. HyperSonic pokazuje razem imię i nazwisko z poczty oraz najnowszą prośbę z czatu. Notatka bez adresu zostaje osobno.

To Ty wybierasz, po czym rozpoznać tę samą osobę. Możesz później zmienić tę zasadę. Oryginalne wpisy zostają.

## 04 / Historia i zaufanie

## Co wiedzieliśmy w marcu?

W marcu odpowiedź brzmiała „wyślij Marcie”. W maju — „wyślij Ewie”. HyperSonic zachowuje każdą zmianę. Możesz sprawdzić, co AI wiedziała danego dnia, aż do pojedynczej informacji.

## Skąd to wiemy?

**Marta powiedziała** · „Od dziś wszystkie oferty dla Atlasu wysyłaj do Ewy.”

**AI wywnioskowała** · „Być może Ewa przejęła obsługę ofert.”

Możesz sprawdzić źródło, datę zapisu i ocenę wiarygodności każdej informacji. Możesz też poprosić AI, żeby odpowiedziała wyłącznie na podstawie wypowiedzi Marty.

*Drugie zdanie oznaczamy jako wniosek także tekstem. Ocena wiarygodności nie jest gwarancją prawdy.*

## 05 / Dla budujących aplikacje

## Zapamiętaj. Przypomnij sobie.

Tak wyglądają dwa polecenia w języku HyperSonic.

**Zapamiętaj**

```aql
MEMORIZE "Od dziś wszystkie oferty dla Atlasu wysyłaj do Ewy."
```

**Przypomnij sobie**

```aql
RECALL "Kto teraz dostaje wyceny w projekcie Atlas?"
```

*Pokaż te dwie linie dopiero po kliknięciu „Zobacz zapytania” pod demonstracją. W przykładzie składni pomijamy autora i datę. W działającym demo przekaż je wraz z obiema wiadomościami.*

**Chcesz zawęzić pytanie?** Możesz poprosić o wiadomości, w których konkretna osoba występuje w określonej roli, na przykład jako nadawca.

*Tu wystarczy link do FIND CONTEXT. Dalsze szczegóły poniżej przenosimy do rozwijanej sekcji „Jak działa baza?”.*

### Jak baza buduje pamięć?

1. **Zachowuje oryginał.** Możesz wrócić do całej wiadomości.
2. **Rozpoznaje znaczenie.** Odróżnia zadania, obserwacje, twierdzenia i fakty.
3. **Łączy szczegóły.** Jedno powiązanie może obejmować Martę, Ewę, ofertę i projekt Atlas. To hiperrelacja.
4. **Przypomina sobie.** Szuka po słowach, znaczeniu i tym, kto lub co pojawia się razem. Gdy pasuje kilka osób, aplikacja może dopytać, o którą chodzi.

### Co dzieje się między rozmowami?

W trybie Dreaming baza wraca do zapisanych informacji i łączy je w większą całość. Nowe wnioski oznacza osobno. Zawsze możesz wrócić do słów, od których wszystko się zaczęło.

### Jedna baza, wiele węzłów

HyperSonic łączy wyszukiwanie tekstowe, wektorowe i kontekstowe. Możesz rozłożyć dane na wiele węzłów. Gdy potrzebujesz szczegółów, zapytaj o historię jednej cechy albo odtwórz stan wiedzy z wybranego dnia.

## 06 / Kontakt

## Co ma pamiętać Twoja AI?

Opowiedz nam o jednym pytaniu, na które Twoja aplikacja powinna umieć odpowiedzieć po miesiącu od rozmowy.

**Porozmawiajmy o Twojej aplikacji**

## Uwagi przed publikacją

- Ambicją marki jest pozycja „pierwszej bazy danych stworzonej dla pamięci AI”. Słowo „pierwsza” wymaga udokumentowania kategorii, daty i porównania z rynkiem.
- Deklarację o miliardzie danych zamieńmy w wynik testu. Podajmy, co liczymy, na ilu węzłach i jak długo trwa odpowiedź przy określonym obciążeniu.
- Przykład Marty to scenariusz demonstracyjny. Przed wdrożeniem sprawdźmy przebieg na działającej bazie i zastąpmy przykładowy adres kontaktowy prawdziwym.
