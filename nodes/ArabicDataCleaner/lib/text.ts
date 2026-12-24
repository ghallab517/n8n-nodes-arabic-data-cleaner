/** Digits written in Arabic (٠-٩) and Persian/Urdu (۰-۹) blocks, plus full-width forms. */
const DIGIT_BLOCK_STARTS = [0x0660, 0x06f0, 0xff10];

/** Zero-width characters, direction marks and byte-order marks that hide inside pasted text. */
const INVISIBLE = /[\u00ad\u061c\u200b-\u200f\u202a-\u202e\u2060-\u2064\u2066-\u2069\ufeff]/g;

/** Harakat, Quranic marks and the superscript alef. */
const TASHKEEL =
	/[\u0610-\u061a\u064b-\u065f\u0670\u06d6-\u06dc\u06df-\u06e4\u06e7\u06e8\u06ea-\u06ed]/g;

const TATWEEL = /\u0640/g;

/** Letters stored as presentation forms, which some PDF and old Windows exports produce. */
const PRESENTATION_FORMS = /[\ufb50-\ufdff\ufe70-\ufefc]+/g;

export function toLatinDigits(text: string): string {
	return text.replace(/[\u0660-\u0669\u06f0-\u06f9\uff10-\uff19]/g, (char) => {
		const code = char.charCodeAt(0);
		const start = DIGIT_BLOCK_STARTS.find((first) => code >= first && code <= first + 9) ?? code;
		return String(code - start);
	});
}

/**
 * Turns the Arabic decimal (٫) and thousands (٬) separators into "." and ",".
 * Only touches separators that sit between two digits.
 */
export function toLatinSeparators(text: string): string {
	const digit = '[0-9\u0660-\u0669\u06f0-\u06f9]';
	return text
		.replace(new RegExp(`(${digit})\u066b(?=${digit})`, 'g'), '$1.')
		.replace(new RegExp(`(${digit})\u066c(?=${digit})`, 'g'), '$1,');
}

export function removeInvisible(text: string): string {
	return text.replace(INVISIBLE, '');
}

/**
 * Tidies a name without changing its spelling: أحمد stays أحمد and فاطمة stays فاطمة.
 */
export function cleanName(text: string): string {
	return removeInvisible(text)
		.replace(PRESENTATION_FORMS, (run) => run.normalize('NFKC'))
		.normalize('NFC')
		.replace(TASHKEEL, '')
		.replace(TATWEEL, '')
		.replace(/\s+/g, ' ')
		.trim();
}

/** Folds the letters that people type interchangeably. The result is for comparing, not for display. */
export function foldArabicLetters(text: string): string {
	return text
		.replace(/[\u0622\u0623\u0625\u0671-\u0673]/g, '\u0627') // آ أ إ ٱ -> ا
		.replace(/\u0624/g, '\u0648') // ؤ -> و
		.replace(/[\u0626\u0649\u06cc]/g, '\u064a') // ئ ى and Persian ی -> ي
		.replace(/\u06a9/g, '\u0643') // Persian ک -> ك
		.replace(/[\u0629\u06c0\u06c1\u06c3\u06d5]/g, '\u0647') // ة and other heh forms -> ه
		.replace(/\u0621/g, ''); // ء
}

/**
 * Builds the key used to compare names. Two spellings of one name give the same key:
 * "أحمد عبد الرحمن" and "احمد عبدالرحمن" both become "احمد عبدالرحمن".
 */
export function nameKey(text: string): string {
	return (
		foldArabicLetters(toLatinDigits(cleanName(text)))
			.normalize('NFD')
			.replace(/[\u0300-\u036f]/g, '')
			.toLowerCase()
			// Apostrophes belong to the word: "O'Neil" and "ONeil" are one name.
			.replace(/['\u2019\u02bc`]/g, '')
			.replace(/[^\p{L}\p{M}\p{N}]+/gu, ' ')
			.trim()
			// "عبد الله" is one name written with or without the space, and so is "ابو بكر".
			.replace(/(^| )(عبد|ابو) (?=\S)/g, '$1$2')
	);
}
