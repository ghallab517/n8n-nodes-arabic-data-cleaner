import { removeInvisible, toLatinDigits } from './text';

export type CountryCode = 'EG' | 'SA' | 'AE' | 'KW' | 'QA' | 'BH' | 'OM';
export type PhoneType = 'mobile' | 'landline';
export type PhoneStatus = 'valid' | 'invalid' | 'unsupported' | 'empty';
export type PhoneIssue =
	| 'letters_or_symbols'
	| 'scientific_notation'
	| 'several_numbers'
	| 'no_country'
	| 'other_country'
	| 'not_in_numbering_plan'
	| 'landline_without_zero'
	| 'landline_not_accepted';

export interface PhoneResult {
	status: PhoneStatus;
	e164: string | null;
	country: CountryCode | null;
	type: PhoneType | null;
	issue: PhoneIssue | null;
}

interface NumberingPlan {
	callingCode: string;
	/** True where a national number is dialled with a leading 0. */
	trunkZero: boolean;
	mobile: RegExp;
	landline: RegExp;
}

/**
 * National significant numbers, without the calling code or the leading 0.
 * Sources for each country are listed in docs/numbering-sources.md.
 */
export const NUMBERING_PLANS: Record<CountryCode, NumberingPlan> = {
	EG: {
		callingCode: '20',
		trunkZero: true,
		mobile: /^1[0125]\d{8}$/,
		landline: /^(?:2\d{8}|3\d{7}|(?:13|4[05-8]|5[05]|6[245689]|8[2468]|9[235-7])\d{7}|57\d{6,7})$/,
	},
	SA: {
		callingCode: '966',
		trunkZero: true,
		mobile: /^5[013-9]\d{7}$/,
		landline: /^1[123467]\d{7}$/,
	},
	AE: {
		callingCode: '971',
		trunkZero: true,
		mobile: /^5\d{8}$/,
		landline: /^[234679][2-8]\d{6}$/,
	},
	KW: {
		callingCode: '965',
		trunkZero: false,
		mobile: /^(?:41\d{6}|[569]\d{7})$/,
		landline: /^2\d{7}$/,
	},
	QA: {
		callingCode: '974',
		trunkZero: false,
		mobile: /^[3567]\d{7}$/,
		landline: /^4\d{7}$/,
	},
	BH: {
		callingCode: '973',
		trunkZero: false,
		mobile:
			/^(?:3[2-9]\d{6}|6(?:300|333|361|366|441|630|63[3-9]|66\d|67[0-6]|69\d)\d{4}|667(?:8[6-8]|97|99)\d{3})$/,
		landline:
			/^(?:1[367]\d{6}|77\d{6}|6(?:111|500|600|631|632|966|969|996|999)\d{4}|66555\d{3}|6688[68]\d{3}|667(?:7\d|8[0-59]|9[0-6]|98)\d{3})$/,
	},
	OM: {
		callingCode: '968',
		trunkZero: false,
		mobile: /^(?:90[1-9]\d{5}|9[1-9]\d{6}|7[124-9]\d{6})$/,
		landline: /^2[1-6]\d{6}$/,
	},
};

const COUNTRIES = Object.keys(NUMBERING_PLANS) as CountryCode[];

export interface PhoneOptions {
	/** Country assumed when the number has no calling code. */
	defaultCountry?: CountryCode;
	acceptLandlines?: boolean;
}

function failure(status: PhoneStatus, issue: PhoneIssue | null): PhoneResult {
	return { status, e164: null, country: null, type: null, issue };
}

function typeOf(country: CountryCode, national: string): PhoneType | null {
	const plan = NUMBERING_PLANS[country];
	if (plan.mobile.test(national)) return 'mobile';
	if (plan.landline.test(national)) return 'landline';
	return null;
}

function success(country: CountryCode, national: string, type: PhoneType): PhoneResult {
	return {
		status: 'valid',
		e164: `+${NUMBERING_PLANS[country].callingCode}${national}`,
		country,
		type,
		issue: null,
	};
}

/** Reads digits that start with a calling code. Returns null when no supported code fits. */
function parseWithCallingCode(digits: string): PhoneResult | null {
	const country = COUNTRIES.find((code) => digits.startsWith(NUMBERING_PLANS[code].callingCode));
	if (!country) return null;

	const plan = NUMBERING_PLANS[country];
	let national = digits.slice(plan.callingCode.length);
	// People often write +20 (0)10... and keep the 0 that belongs to the local form only.
	if (plan.trunkZero && national.startsWith('0')) national = national.slice(1);

	const type = typeOf(country, national);
	return type ? success(country, national, type) : failure('invalid', 'not_in_numbering_plan');
}

function parseNational(digits: string, country: CountryCode): PhoneResult {
	const plan = NUMBERING_PLANS[country];
	const hasZero = plan.trunkZero && digits.startsWith('0');
	const national = hasZero ? digits.slice(1) : digits;
	const type = typeOf(country, national);

	// Spreadsheets drop the leading 0. A mobile is still clear without it, but a landline could
	// be a local number with no area code, so it is reported instead of guessed.
	if (type === 'mobile' || (type === 'landline' && (hasZero || !plan.trunkZero))) {
		return success(country, national, type);
	}

	const withCode = parseWithCallingCode(digits);
	if (withCode?.status === 'valid') return withCode;

	return failure('invalid', type ? 'landline_without_zero' : 'not_in_numbering_plan');
}

function parseDigits(text: string, options: PhoneOptions): PhoneResult {
	let compact = text.replace(/[\s()./\-\u2010-\u2015\u2212\u0640]/g, '').replace(/\uff0b/g, '+');
	// Copying from right-to-left text can move the plus sign to the end.
	if (/^\d+\+$/.test(compact)) compact = `+${compact.slice(0, -1)}`;
	if (!/^\+?\d+$/.test(compact)) return failure('invalid', 'letters_or_symbols');

	const international = /^(?:\+|00)/.exec(compact);
	if (international) {
		const digits = compact.slice(international[0].length);
		return parseWithCallingCode(digits) ?? failure('unsupported', 'other_country');
	}

	if (options.defaultCountry) return parseNational(compact, options.defaultCountry);

	const withCode = parseWithCallingCode(compact);
	return withCode?.status === 'valid' ? withCode : failure('invalid', 'no_country');
}

export function normalizePhone(value: unknown, options: PhoneOptions = {}): PhoneResult {
	if (value === null || value === undefined) return failure('empty', null);
	if (typeof value !== 'string' && typeof value !== 'number') {
		return failure('invalid', 'letters_or_symbols');
	}

	let text = toLatinDigits(removeInvisible(String(value))).trim();
	if (text === '') return failure('empty', null);

	if (/^\+?\d+(?:[.,]\d+)?e\+?\d+$/i.test(text)) return failure('invalid', 'scientific_notation');
	// A number column exported as text: "966501234567.0".
	text = text.replace(/^(\+?\d+)\.0+$/, '$1');

	const parts = text
		.split(/[/\\,;|\n\u060c\u061b]| or | او | أو /i)
		.filter((part) => part.replace(/\D/g, '').length >= 7);
	if (parts.length > 1) return failure('invalid', 'several_numbers');

	const result = parseDigits(text, options);
	if (result.type === 'landline' && options.acceptLandlines === false) {
		return { ...result, status: 'invalid', e164: null, issue: 'landline_not_accepted' };
	}
	return result;
}

/**
 * A value that is equal for equal phone numbers, or null when the number can't be trusted.
 * Numbers from other countries can't be validated here, but two copies of one still match.
 */
export function phoneKey(value: unknown, options: PhoneOptions = {}): string | null {
	const result = normalizePhone(value, options);
	if (result.status !== 'unsupported') return result.e164;
	return `+${toLatinDigits(String(value)).replace(/\D/g, '').replace(/^00/, '')}`;
}
