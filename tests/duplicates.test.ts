import { describe, expect, it } from 'vitest';

import {
	findDuplicates,
	nameSimilarity,
	type DuplicateRecord,
	type MatchMode,
} from '../nodes/ArabicDataCleaner/lib/duplicates';
import { nameKey } from '../nodes/ArabicDataCleaner/lib/text';

const run = (records: DuplicateRecord[], mode: MatchMode = 'smart', threshold = 0.85) =>
	findDuplicates(records, { mode, threshold, minNameWords: 2 });
const statuses = (records: DuplicateRecord[], mode?: MatchMode) =>
	run(records, mode).map((result) => result.status);
const similar = (a: string, b: string) => nameSimilarity(nameKey(a), nameKey(b)) >= 0.85;

const A = '+201001234567';
const B = '+201112345678';

describe('name similarity', () => {
	it.each([
		['أحمد إبراهيم', 'احمد ابراهيم'],
		['أحمد إبراهيم', 'أحمد ابرهيم'],
		['عبد الرحمن سعيد', 'عبدالرحمن سعيد'],
		['نور الدين علي', 'نورالدين علي'],
		['أحمد علي', 'أحمد محمد علي'],
		['محمد بن سالم', 'محمد سالم'],
		['Mariam Hassan', 'MARIAM  HASSAN'],
	])('%s ~ %s', (a, b) => {
		expect(similar(a, b)).toBe(true);
		expect(similar(b, a)).toBe(true);
	});

	it.each([
		['محمد علي', 'محمود علي'],
		['محمد علي حسن إبراهيم', 'محمود علي حسن إبراهيم'],
		['حسن سعيد', 'حسين سعيد'],
		['أحمد محمد', 'محمد أحمد'],
		['عبد الرحمن علي', 'عبد الرحيم علي'],
		['أحمد', 'أحمد علي'],
		['منى سعيد علي', 'سعيد علي'],
		['', ''],
	])('%s is not %s', (a, b) => {
		expect(similar(a, b)).toBe(false);
		expect(similar(b, a)).toBe(false);
	});
});

describe('findDuplicates', () => {
	it('keeps every record, in order', () => {
		const records = [{ name: 'أحمد علي', phone: A }, { name: 'سارة حسن', phone: B }, {}];
		expect(run(records)).toHaveLength(3);
		expect(statuses(records)).toEqual(['unique', 'unique', 'unique']);
	});

	it('flags the same phone, even with another name', () => {
		const result = run([
			{ name: 'أحمد علي', phone: A },
			{ name: 'سارة علي', phone: A },
		]);
		expect(result[0]).toEqual({
			status: 'first',
			group: 1,
			matchIndex: 1,
			score: 1,
			reason: 'phone',
		});
		expect(result[1]).toMatchObject({ status: 'possible_duplicate', group: 1, matchIndex: 0 });
	});

	it('smart mode trusts two different phones over two equal names', () => {
		const records = [
			{ name: 'محمد أحمد', phone: A },
			{ name: 'محمد احمد', phone: B },
		];
		expect(statuses(records)).toEqual(['unique', 'unique']);
		expect(statuses(records, 'phoneOrName')).toEqual(['first', 'possible_duplicate']);
	});

	it('smart mode uses the name when a phone is missing', () => {
		const result = run([
			{ name: 'فاطمة الزهراء', phone: A },
			{ name: 'فاطمه الزهراء', phone: null },
		]);
		expect(result[1]).toMatchObject({ status: 'possible_duplicate', reason: 'name', score: 1 });
	});

	it('phoneAndName needs both', () => {
		const records = [
			{ name: 'أحمد علي', phone: A },
			{ name: 'سارة علي', phone: A },
			{ name: 'احمد على', phone: A },
		];
		expect(statuses(records, 'phoneAndName')).toEqual(['first', 'unique', 'possible_duplicate']);
	});

	it('does not match first names alone, unless the phone agrees', () => {
		expect(statuses([{ name: 'محمد' }, { name: 'محمد' }])).toEqual(['unique', 'unique']);
		expect(
			run([
				{ name: 'محمد', phone: A },
				{ name: 'محمد', phone: A },
			])[1].reason,
		).toBe('phone_and_name');
	});

	it('never matches records by what is missing', () => {
		expect(statuses([{ phone: null }, { phone: null }], 'phone')).toEqual(['unique', 'unique']);
		expect(statuses([{ name: '' }, { name: '' }], 'name')).toEqual(['unique', 'unique']);
	});

	it('numbers separate groups separately', () => {
		const result = run([
			{ name: 'أ', phone: A },
			{ name: 'ب', phone: B },
			{ name: 'ج', phone: B },
			{ name: 'د', phone: A },
		]);
		expect(result.map((entry) => entry.group)).toEqual([1, 2, 2, 1]);
	});

	it('handles 5,000 records in a few seconds', { timeout: 20_000 }, () => {
		const words = ['محمد', 'أحمد', 'سارة', 'منى', 'كريم', 'يوسف', 'هدى', 'عمر'];
		const records = Array.from({ length: 5000 }, (_, i) => ({
			name: `${words[i % 8]} ${words[(i >> 3) % 8]} ${words[(i >> 6) % 8]}`,
			phone: i % 3 ? `+2010${String(i).padStart(8, '0')}` : null,
		}));
		expect(run(records)).toHaveLength(5000);
	});
});

/** Compares every pair in the plainest way, to check the faster search against it. */
function pairwise(records: DuplicateRecord[], mode: MatchMode, threshold: number) {
	const keys = records.map((record) => nameKey(record.name ?? ''));
	const group = records.map((_, index) => index);
	const best = records.map(() => ({ score: 0, reason: null as string | null }));
	records.forEach((a, i) =>
		records.forEach((b, j) => {
			if (j <= i) return;
			const samePhone = Boolean(a.phone) && a.phone === b.phone;
			const phonesDiffer = Boolean(a.phone && b.phone) && !samePhone;
			const similarity = nameSimilarity(keys[i], keys[j]);
			const words = Math.min(keys[i].split(' ').length, keys[j].split(' ').length);
			const sameName = similarity >= threshold && (words >= 2 || (samePhone && mode !== 'name'));
			const match = {
				phone: samePhone,
				name: sameName,
				phoneAndName: samePhone && sameName,
				phoneOrName: samePhone || sameName,
				smart: samePhone || (sameName && !phonesDiffer),
			}[mode];
			if (!match) return;
			const byPhone = samePhone && mode !== 'name';
			const score = byPhone ? 1 : Math.round(similarity * 100) / 100;
			for (const index of [i, j]) best[index].score = Math.max(best[index].score, score);
			const [low, high] = [group[i], group[j]].sort((x, y) => x - y);
			group.forEach((value, index) => {
				if (value === high) group[index] = low;
			});
		}),
	);
	const numbers = new Map<number, number>();
	return best.map(({ score }, index) => {
		if (score === 0) return { score: null, group: null };
		if (!numbers.has(group[index])) numbers.set(group[index], numbers.size + 1);
		return { score, group: numbers.get(group[index]) };
	});
}

describe('the fast search agrees with comparing every pair', () => {
	const words =
		'أحمد احمد محمد محمود إبراهيم ابرهيم نور الدين نورالدين علي على حسن حسين فاطمة فاطمه'.split(
			' ',
		);
	let seed = 7;
	const random = (limit: number) => {
		seed = (seed * 16807) % 2147483647;
		return seed % limit;
	};

	it.each<[MatchMode, number]>([
		['smart', 0.85],
		['smart', 0.6],
		['phoneOrName', 0.85],
		['phoneAndName', 0.7],
		['phone', 0.85],
		['name', 0.85],
		['name', 1],
	])('%s at %s', (mode, threshold) => {
		for (let round = 0; round < 40; round++) {
			const records = Array.from({ length: 25 }, () => ({
				name: Array.from({ length: random(5) }, () => words[random(words.length)]).join(' '),
				phone: random(3) ? `+2010000000${random(20)}` : null,
			}));
			const fast = run(records, mode, threshold).map(({ score, group }) => ({ score, group }));
			expect(fast).toEqual(pairwise(records, mode, threshold));
		}
	});
});
