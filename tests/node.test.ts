import type { IDataObject, IExecuteFunctions, INodeExecutionData } from 'n8n-workflow';
import { describe, expect, it } from 'vitest';

import { ArabicDataCleaner } from '../nodes/ArabicDataCleaner/ArabicDataCleaner.node';

type Parameters = Record<string, unknown>;

async function execute(
	input: Array<IDataObject | INodeExecutionData>,
	parameters: Parameters,
	continueOnFail = false,
): Promise<INodeExecutionData[]> {
	const items = input.map((item) =>
		'json' in item ? item : { json: item },
	) as INodeExecutionData[];
	const context = {
		getInputData: () => items,
		getNode: () => ({ name: 'Arabic Data Cleaner', type: 'test', typeVersion: 1 }),
		getNodeParameter: (name: string, _index: number, fallback?: unknown) =>
			parameters[name] ?? fallback,
		continueOnFail: () => continueOnFail,
	} as unknown as IExecuteFunctions;
	return (await new ArabicDataCleaner().execute.call(context))[0];
}

const phoneParameters = { operation: 'normalizePhone', phoneField: 'phone', defaultCountry: 'EG' };

describe('Arabic Data Cleaner node', () => {
	it('keeps the original phone beside the result', async () => {
		const input = { id: 7, phone: '٠١٠٠١٢٣٤٥٦٧' };
		const [item] = await execute([input], phoneParameters);
		expect(item.json).toEqual({
			id: 7,
			phone: '٠١٠٠١٢٣٤٥٦٧',
			phone_e164: '+201001234567',
			phone_status: 'valid',
			phone_country: 'EG',
			phone_type: 'mobile',
			phone_issue: null,
		});
		expect(item.pairedItem).toEqual({ item: 0 });
		expect(input).toEqual({ id: 7, phone: '٠١٠٠١٢٣٤٥٦٧' });
	});

	it('writes nested results next to the nested field', async () => {
		const input = { customer: { name: 'أحمد  عبد الله', city: 'القاهرة' } };
		const [item] = await execute([input], {
			operation: 'normalizeName',
			nameFields: 'customer.name',
		});
		expect(item.json.customer).toEqual({
			name: 'أحمد  عبد الله',
			city: 'القاهرة',
			name_clean: 'أحمد عبد الله',
			name_key: 'احمد عبدالله',
		});
		expect(input.customer).not.toHaveProperty('name_clean');
	});

	it('reads a column whose name contains a dot', async () => {
		const [item] = await execute([{ 'Phone No.': '01001234567' }], {
			...phoneParameters,
			phoneField: 'Phone No.',
		});
		expect(item.json['Phone No._e164']).toBe('+201001234567');
	});

	it('converts several fields and leaves numbers as numbers', async () => {
		const [item] = await execute([{ price: '١٬٢٥٠٫٥', qty: 3 }], {
			operation: 'convertDigits',
			digitFields: 'price, qty, missing',
			options: { convertSeparators: true },
		});
		expect(item.json).toMatchObject({ price_latin: '1,250.5', qty_latin: 3, missing_latin: null });
	});

	it('flags duplicates and returns every item', async () => {
		const output = await execute(
			[
				{ name: 'أحمد علي', phone: '01001234567' },
				{ name: 'منى سعيد', phone: '01112345678' },
				{ name: 'احمد على', phone: '+20 100 123 4567' },
			],
			{
				operation: 'findDuplicates',
				matchMode: 'smart',
				duplicateNameField: 'name',
				duplicatePhoneField: 'phone',
				defaultCountry: 'EG',
			},
		);
		expect(output.map((item) => item.json.duplicate_status)).toEqual([
			'first',
			'unique',
			'possible_duplicate',
		]);
		expect(output[2].json).toMatchObject({
			duplicate_match_index: 0,
			duplicate_reason: 'phone_and_name',
		});
	});

	it('refuses to replace a field the item already has, unless told to', async () => {
		const input = { phone: '01001234567', phone_e164: 'mine' };
		await expect(execute([input], phoneParameters)).rejects.toThrow('phone_e164');

		const [replaced] = await execute([input], {
			...phoneParameters,
			options: { overwrite: true },
		});
		expect(replaced.json.phone_e164).toBe('+201001234567');

		const [failed, passed] = await execute(
			[input, { phone: '01001234567' }],
			phoneParameters,
			true,
		);
		expect(failed.json).toMatchObject({ phone_e164: 'mine' });
		expect(failed.json.error).toContain('phone_e164');
		expect(passed.json.phone_status).toBe('valid');
	});

	it('keeps binary data and handles an empty input', async () => {
		const binary = { file: { data: '', mimeType: 'text/plain' } };
		const [item] = await execute([{ json: { phone: '' }, binary }], phoneParameters);
		expect(item.binary).toEqual(binary);
		expect(item.json.phone_status).toBe('empty');
		expect(await execute([], phoneParameters)).toEqual([]);
	});

	it('asks for a field name when none is given', async () => {
		await expect(
			execute([{ a: 1 }], { operation: 'convertDigits', digitFields: ' , ' }),
		).rejects.toThrow('at least one field');
	});
});
