import { describe, expect, it } from 'vitest';

import {
	cleanName,
	nameKey,
	toLatinDigits,
	toLatinSeparators,
} from '../nodes/ArabicDataCleaner/lib/text';

describe('toLatinDigits', () => {
	it.each([
		['٠١٢٣٤٥٦٧٨٩', '0123456789'],
		['۰۱۲۳۴۵۶۷۸۹', '0123456789'],
		['０１２３４５６７８９', '0123456789'],
		['الطلب رقم ٤٥ بتاريخ 3/٢', 'الطلب رقم 45 بتاريخ 3/2'],
		['no digits', 'no digits'],
		['', ''],
	])('%s -> %s', (input, expected) => expect(toLatinDigits(input)).toBe(expected));
});

describe('toLatinSeparators', () => {
	it('converts separators only between digits', () => {
		expect(toLatinDigits(toLatinSeparators('١٬٢٣٤٫٥٠'))).toBe('1,234.50');
		expect(toLatinSeparators('٫ وحدها')).toBe('٫ وحدها');
	});
});

describe('cleanName', () => {
	it.each([
		['keeps hamza and taa marbuta', 'أحمد فاطمة', 'أحمد فاطمة'],
		['keeps yaa and alef maqsura', 'مصطفى علي', 'مصطفى علي'],
		['removes tashkeel', 'مُحَمَّد', 'محمد'],
		['removes the superscript alef', 'عبد الرحمٰن', 'عبد الرحمن'],
		['removes tatweel', 'محـــمد', 'محمد'],
		['fixes spacing', '  منى \u00a0  سعيد\t', 'منى سعيد'],
		['removes direction marks', '\u202bسارة\u202c\u200f', 'سارة'],
		['joins presentation forms', '\ufee3\ufea4\ufee4\ufeaa', 'محمد'],
		['composes a separate hamza mark', 'ا\u0654حمد', 'أحمد'],
		['leaves Latin accents alone', 'José  García', 'José García'],
		['handles an empty name', '   ', ''],
	])('%s', (_, input, expected) => expect(cleanName(input)).toBe(expected));
});

describe('nameKey', () => {
	it.each([
		['أحمد', 'احمد'],
		['إبراهيم', 'ابراهيم'],
		['آمنة', 'امنه'],
		['فاطمة', 'فاطمه'],
		['مصطفى', 'مصطفي'],
		['مصطفی', 'مصطفي'],
		['کریم', 'كريم'],
		['عبد الرحمن', 'عبدالرحمن'],
		['أبو بكر', 'ابوبكر'],
		['هناء', 'هنا'],
		['رؤوف', 'رووف'],
		['محمد (العمل)', 'محمد العمل'],
		["Mona O'Neil", 'mona oneil'],
		['José', 'jose'],
	])('%s and %s give one key', (a, b) => expect(nameKey(a)).toBe(nameKey(b)));

	it('keeps different names apart', () => {
		expect(nameKey('حسن')).not.toBe(nameKey('حسين'));
		expect(nameKey('سعيد')).not.toBe(nameKey('سعد'));
	});

	it('does not join "عبد" when it is the last word or part of another word', () => {
		expect(nameKey('محمد عبد')).toBe('محمد عبد');
		expect(nameKey('معبد علي')).toBe('معبد علي');
	});
});
