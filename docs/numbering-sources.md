# Where the phone rules come from

The patterns live in `nodes/ArabicDataCleaner/lib/phone.ts`. They were written from the national
numbering plans that each country sent to the ITU, and from the UAE regulator's own plan. They were
then compared with the metadata in `libphonenumber-js` 1.13.19. That package is not a dependency.

| Country              | Source                                                                                                                                                                                                             | Document date |
| -------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------- |
| Egypt                | [ITU, +20](https://www.itu.int/dms_pub/itu-t/oth/02/02/T020200003E0004PDFE.pdf)                                                                                                                                    | 2017          |
| Saudi Arabia         | [ITU, +966](https://www.itu.int/dms_pub/itu-t/oth/02/02/T02020000B70006PDFE.pdf)                                                                                                                                   | July 2026     |
| United Arab Emirates | [TDRA National Numbering Plan 5.3](https://tdra.gov.ae/-/media/About/regulations-and-ruling/EN/National-Number-Plan-pdf.ashx) and [ITU, +971](https://www.itu.int/dms_pub/itu-t/oth/02/02/T02020000DC0001PDFE.pdf) | 2015 and 2009 |
| Kuwait               | [ITU, +965](https://www.itu.int/dms_pub/itu-t/oth/02/02/T02020000730012PDFE.pdf)                                                                                                                                   | 2022          |
| Qatar                | [ITU, +974](https://www.itu.int/dms_pub/itu-t/oth/02/02/T02020000AB0002PDFE.pdf)                                                                                                                                   | 2023          |
| Bahrain              | [ITU, +973](https://www.itu.int/dms_pub/itu-t/oth/02/02/T02020000110008PDFE.pdf)                                                                                                                                   | December 2023 |
| Oman                 | [ITU, +968](https://www.itu.int/dms_pub/itu-t/oth/02/02/T020200009F0009PDFE.pdf)                                                                                                                                   | October 2025  |

## Choices worth knowing

- **Egypt:** the ITU file holds a 2014 table and 2017 updates. The later one is used, so `015` is a
  mobile prefix and not an area code.
- **Saudi Arabia:** `052` is refused, because the plan reserves it for future use. The rest of `05`
  is accepted, including blocks that are only partly assigned.
- **United Arab Emirates:** the plan gives all of `050` to `059` to mobiles and does not say which
  prefixes are in use, so all ten are accepted.
- **Bahrain:** ranges are matched by prefix, so a few unassigned blocks inside `3x`, `13`, `16` and
  `17` are accepted.
- Short codes, freephone, premium and machine-to-machine numbers are not accepted anywhere.

Numbering plans change. If a real number is refused, open an issue with its prefix only, never the
full number.
