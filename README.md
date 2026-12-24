# n8n-nodes-arabic-data-cleaner

An [n8n](https://n8n.io) community node that cleans Arabic customer data: digits, phone numbers from
Egypt and the Gulf, names, and possible duplicates.

It makes no network calls, needs no credentials and has no runtime dependencies. Your original
fields are never changed, because every result goes into a new field beside them.

[Operations](#operations) · [Installation](#installation) · [Example](#example-workflow) ·
[Known limits](#known-limits) · [بالعربي](#بالعربي)

## Operations

### Convert Digits

Turns Arabic (`٠١٢`), Persian and Urdu (`۰۱۲`) and full-width digits into `0-9`. The result goes into
`<field>_latin`. An option also converts the Arabic decimal and thousands separators.

### Normalize Phone Number

Reads numbers from Egypt, Saudi Arabia, the UAE, Kuwait, Qatar, Bahrain and Oman, and writes them as
E.164. All of these become `+201001234567`:

`٠١٠٠١٢٣٤٥٦٧` · `0100 123 4567` · `+20 (0)100 123 4567` · `00201001234567` · `+2 01001234567` ·
`1001234567` (a spreadsheet dropped the 0)

| New field         | Holds                                                          |
| ----------------- | -------------------------------------------------------------- |
| `<field>_e164`    | The number, or `null` when it isn't valid                      |
| `<field>_status`  | `valid`, `invalid`, `unsupported` (another country) or `empty` |
| `<field>_country` | `EG`, `SA`, `AE`, `KW`, `QA`, `BH` or `OM`                     |
| `<field>_type`    | `mobile` or `landline`                                         |
| `<field>_issue`   | Why it was refused, see below                                  |

| Issue                   | Meaning                                                       |
| ----------------------- | ------------------------------------------------------------- |
| `not_in_numbering_plan` | Wrong length, or a prefix the country doesn't use             |
| `several_numbers`       | The cell holds more than one number                           |
| `scientific_notation`   | A spreadsheet rounded it, for example `2.01001E+11`           |
| `letters_or_symbols`    | Text or an extension is mixed in                              |
| `landline_without_zero` | It could be a landline, but the area code isn't certain       |
| `landline_not_accepted` | You turned off **Accept Landlines**                           |
| `no_country`            | There is no calling code and **Default Country** is None      |
| `other_country`         | The calling code belongs to a country this node doesn't cover |

"Valid" means that the number fits the country's numbering plan. It doesn't mean that the line is in
service. The rules and their official sources are in
[docs/numbering-sources.md](docs/numbering-sources.md).

### Normalize Name

Adds two fields:

- `<field>_clean` is for people to read. It removes tashkeel, tatweel, hidden characters and extra
  spaces, and keeps the spelling: `أحمد` stays `أحمد`.
- `<field>_key` is for matching. It also folds letters that people type interchangeably (`أ إ آ` and
  `ا`, `ة` and `ه`, `ى` and `ي`) and joins `عبد الرحمن` into `عبدالرحمن`. Don't show it to customers.

### Find Duplicates

Compares all the items with one another and flags the ones that may be the same person. It never
removes or merges anything.

| New field               | Holds                                                     |
| ----------------------- | --------------------------------------------------------- |
| `duplicate_status`      | `unique`, `first` or `possible_duplicate`                 |
| `duplicate_group`       | Items that match share a number                           |
| `duplicate_match_index` | Position of the closest match, counted from 0             |
| `duplicate_score`       | 1 for an equal phone, otherwise how similar the names are |
| `duplicate_reason`      | `phone`, `name` or `phone_and_name`                       |

**Match By** sets the rule. By default, two items match when their phone numbers are equal, or when
their names are similar and at least one phone is missing or unreadable. Two people with the same
name and different phones stay separate.

Names are compared word by word, and every word has to be close. That way `أحمد إبراهيم` matches
`احمد ابرهيم`, but `محمد علي` doesn't match `محمود علي`.

## Installation

The package isn't on npm yet. To try it on your own n8n:

```bash
npm install
npm run build
npm pack
```

Then, on the machine that runs n8n, install the `.tgz` file in the custom nodes folder and restart n8n:

```bash
mkdir -p ~/.n8n/nodes
cd ~/.n8n/nodes
npm install /path/to/n8n-nodes-arabic-data-cleaner-0.1.0.tgz
```

## Example workflow

Import [examples/clean-customer-list.json](examples/clean-customer-list.json). It runs the four
operations on six made-up customers.

## Known limits

- This is a first version. It has been tested on made-up data only, not on a real customer list.
- Some official numbering documents are old: Egypt's is from 2017 and the UAE's is from 2015. A prefix
  opened since then may be refused. All dates are in
  [docs/numbering-sources.md](docs/numbering-sources.md).
- A number without a calling code is read as the **Default Country**. In an Egyptian list, the Saudi
  mobile `0501234567` looks like a Mansoura landline. Check `_type`, or turn off **Accept Landlines**.
- An Arabic name isn't matched with its English spelling: `أحمد` and `Ahmed` stay separate.
- Relatives often share a phone, so a match by `phone` alone needs a person to look at it.
- Groups are chained. If A matches B and B matches C, all three share a group even when A and C
  don't match directly.
- Find Duplicates needs the whole list in one run. In a test, 10,000 made-up items took under a second
  to compare. It can't see items from earlier runs.

## Compatibility

Tested on n8n 2.50.20 with Node.js 24, by running the example workflow from the command line.

## Development

```bash
npm install
npm test
npm run lint
npm run build
```

## بالعربي

Node لـ n8n بتنضف بيانات العملاء العربي من غير ما تغيّر البيانات الأصلية. كل نتيجة بتنزل في خانة
جديدة جنب الأصل.

- **Convert Digits:** بتحوّل الأرقام العربي والفارسي لـ `0-9`.
- **Normalize Phone Number:** بتراجع أرقام مصر والسعودية والإمارات والكويت وقطر والبحرين وعُمان،
  وتكتبها بالصيغة الدولية، ولو الرقم غلط بتقول السبب.
- **Normalize Name:** بتشيل التشكيل والتطويل والمسافات الزيادة، وبتعمل مفتاح للمقارنة يخلي
  "أحمد" و"احمد" حاجة واحدة.
- **Find Duplicates:** بتعلّم على العملاء اللي ممكن يكونوا متكررين، ومش بتمسح حد.

"رقم صحيح" معناها إن شكله مطابق لخطة ترقيم البلد، مش إن الخط شغال.

## License

[MIT](LICENSE.md)
