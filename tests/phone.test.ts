import { describe, expect, it } from 'vitest';

import {
	normalizePhone,
	phoneKey,
	type CountryCode,
	type PhoneIssue,
} from '../nodes/ArabicDataCleaner/lib/phone';

// Every number here is made up.
const parse = (value: unknown, defaultCountry?: CountryCode) =>
	normalizePhone(value, { defaultCountry });

describe('one number, many spellings', () => {
	it.each([
		['01001234567'],
		['0100 123 4567'],
		['(010) 0123-4567'],
		['+201001234567'],
		['+20 100 123 4567'],
		['+20 (0)100 123 4567'],
		['00201001234567'],
		['201001234567'],
		['+2 01001234567'],
		['٠١٠٠١٢٣٤٥٦٧'],
		['۰۱۰۰۱۲۳۴۵۶۷'],
		['٠١٠٠-123-٤٥٦٧'],
		['\u202a+20 100 123 4567\u202c'],
		['201001234567+'],
		['＋201001234567'],
		['1001234567'],
		[1001234567],
		[201001234567],
		['201001234567.0'],
	])('%s', (value) => {
		expect(parse(value, 'EG')).toEqual({
			status: 'valid',
			e164: '+201001234567',
			country: 'EG',
			type: 'mobile',
			issue: null,
		});
	});
});

describe('each country', () => {
	it.each<[CountryCode, string, string, string]>([
		['EG', '01112345678', '+201112345678', 'mobile'],
		['EG', '01212345678', '+201212345678', 'mobile'],
		['EG', '01512345678', '+201512345678', 'mobile'],
		['EG', '02 2791 2345', '+20227912345', 'landline'],
		['EG', '03 591 2345', '+2035912345', 'landline'],
		['EG', '050 231 2345', '+20502312345', 'landline'],
		['SA', '0501234567', '+966501234567', 'mobile'],
		['SA', '0571234567', '+966571234567', 'mobile'],
		['SA', '011 412 3456', '+966114123456', 'landline'],
		['AE', '050 123 4567', '+971501234567', 'mobile'],
		['AE', '04 312 3456', '+97143123456', 'landline'],
		['KW', '5012 3456', '+96550123456', 'mobile'],
		['KW', '4112 3456', '+96541123456', 'mobile'],
		['KW', '2224 1234', '+96522241234', 'landline'],
		['QA', '3312 3456', '+97433123456', 'mobile'],
		['QA', '4412 3456', '+97444123456', 'landline'],
		['BH', '3912 3456', '+97339123456', 'mobile'],
		['BH', '6633 1234', '+97366331234', 'mobile'],
		['BH', '1712 3456', '+97317123456', 'landline'],
		['OM', '9212 3456', '+96892123456', 'mobile'],
		['OM', '7112 3456', '+96871123456', 'mobile'],
		['OM', '2412 3456', '+96824123456', 'landline'],
	])('%s %s', (country, value, e164, type) => {
		expect(parse(value, country)).toMatchObject({ status: 'valid', e164, country, type });
		// The E.164 form reads back the same, whatever the default country is.
		expect(parse(e164, 'EG')).toMatchObject({ status: 'valid', e164, country, type });
		expect(parse(e164)).toMatchObject({ status: 'valid', e164, country, type });
	});

	it('reads a Gulf number with its calling code in an Egyptian list', () => {
		expect(parse('966501234567', 'EG')).toMatchObject({ country: 'SA', e164: '+966501234567' });
	});
});

describe('numbers it refuses to guess', () => {
	it.each<[string, unknown, CountryCode | undefined, PhoneIssue]>([
		['a digit is missing', '0100123456', 'EG', 'not_in_numbering_plan'],
		['a digit is extra', '010012345678', 'EG', 'not_in_numbering_plan'],
		['no such mobile prefix', '01312345678', 'EG', 'not_in_numbering_plan'],
		['a reserved Saudi prefix', '0521234567', 'SA', 'not_in_numbering_plan'],
		['a leading 0 where none is used', '050123456', 'KW', 'not_in_numbering_plan'],
		['wrong length after the code', '+97150123456', undefined, 'not_in_numbering_plan'],
		['a landline without its 0', '227912345', 'EG', 'landline_without_zero'],
		['no country known', '01001234567', undefined, 'no_country'],
		['two numbers in one cell', '01001234567 / 01112345678', 'EG', 'several_numbers'],
		['two numbers with an Arabic comma', '01001234567، 01112345678', 'EG', 'several_numbers'],
		['two numbers joined by "or"', '01001234567 أو 01112345678', 'EG', 'several_numbers'],
		['a spreadsheet rounded it', '2.01001E+11', 'EG', 'scientific_notation'],
		['an extension', '0227912345 ext 12', 'EG', 'letters_or_symbols'],
		['only words', 'لا يوجد', 'EG', 'letters_or_symbols'],
		['an object', { number: 1 }, 'EG', 'letters_or_symbols'],
	])('%s', (_, value, country, issue) => {
		expect(parse(value, country)).toMatchObject({ status: 'invalid', e164: null, issue });
	});

	it('does not turn a short decimal export into a longer number', () => {
		expect(parse('5012345.0', 'KW').status).toBe('invalid');
	});

	it.each([[''], ['   '], ['\u200f'], [null], [undefined]])('empty value %j', (value) => {
		expect(parse(value, 'EG')).toMatchObject({ status: 'empty', e164: null, issue: null });
	});

	it('reports other countries as unsupported, not as wrong', () => {
		expect(parse('+44 20 7946 0958', 'EG')).toMatchObject({
			status: 'unsupported',
			issue: 'other_country',
		});
	});
});

describe('options and keys', () => {
	it('can refuse landlines', () => {
		const options = { defaultCountry: 'EG', acceptLandlines: false } as const;
		expect(normalizePhone('0227912345', options)).toMatchObject({
			status: 'invalid',
			e164: null,
			type: 'landline',
			issue: 'landline_not_accepted',
		});
		expect(normalizePhone('01001234567', options).status).toBe('valid');
	});

	it('matches two copies of a number from another country', () => {
		expect(phoneKey('+44 20 7946 0958')).toBe(phoneKey('0044-2079460958'));
		expect(phoneKey('123', { defaultCountry: 'EG' })).toBeNull();
	});

	it('knows its limit: a Saudi mobile without its code looks like a Mansoura landline', () => {
		expect(parse('0501234567', 'EG')).toMatchObject({ country: 'EG', type: 'landline' });
	});
});
