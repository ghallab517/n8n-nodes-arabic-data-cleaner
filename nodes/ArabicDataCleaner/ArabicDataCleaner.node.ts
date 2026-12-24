import type {
	IDataObject,
	IExecuteFunctions,
	INodeExecutionData,
	INodeType,
	INodeTypeDescription,
} from 'n8n-workflow';
import { NodeConnectionTypes, NodeOperationError } from 'n8n-workflow';

import { findDuplicates, type MatchMode } from './lib/duplicates';
import { addBeside, FieldExistsError, getField, parseFieldList } from './lib/fields';
import { normalizePhone, phoneKey, type CountryCode } from './lib/phone';
import { cleanName, nameKey, toLatinDigits, toLatinSeparators } from './lib/text';

type CountryParameter = CountryCode | 'none';

function asText(value: unknown): string {
	return typeof value === 'string' || typeof value === 'number' ? String(value) : '';
}

export class ArabicDataCleaner implements INodeType {
	description: INodeTypeDescription = {
		displayName: 'Arabic Data Cleaner',
		name: 'arabicDataCleaner',
		icon: { light: 'file:arabicDataCleaner.svg', dark: 'file:arabicDataCleaner.dark.svg' },
		group: ['transform'],
		version: [1],
		subtitle: '={{$parameter["operation"]}}',
		description: 'Clean digits, phone numbers and names in Arabic customer data',
		defaults: {
			name: 'Arabic Data Cleaner',
		},
		inputs: [NodeConnectionTypes.Main],
		outputs: [NodeConnectionTypes.Main],
		usableAsTool: true,
		properties: [
			{
				displayName: 'Operation',
				name: 'operation',
				type: 'options',
				noDataExpression: true,
				options: [
					{
						name: 'Convert Digits',
						value: 'convertDigits',
						description: 'Turn Arabic and Persian digits into 0-9',
						action: 'Convert digits',
					},
					{
						name: 'Find Duplicates',
						value: 'findDuplicates',
						description: 'Flag items that may be the same person, without removing any',
						action: 'Find duplicates',
					},
					{
						name: 'Normalize Name',
						value: 'normalizeName',
						description: 'Tidy Arabic names and build a key for matching spellings',
						action: 'Normalize a name',
					},
					{
						name: 'Normalize Phone Number',
						value: 'normalizePhone',
						description: 'Check Egypt and Gulf numbers and write them as E.164',
						action: 'Normalize a phone number',
					},
				],
				default: 'normalizePhone',
			},

			// Convert digits
			{
				displayName: 'Fields',
				name: 'digitFields',
				type: 'string',
				required: true,
				default: '',
				placeholder: 'e.g. price, order.quantity',
				description:
					'Names of the fields to convert, separated by commas. Use a dot for nested fields. The result is added as a new field that ends in "_latin".',
				displayOptions: { show: { operation: ['convertDigits'] } },
			},

			// Normalize name
			{
				displayName: 'Name Fields',
				name: 'nameFields',
				type: 'string',
				required: true,
				default: 'name',
				placeholder: 'e.g. name, customer.full_name',
				description:
					'Names of the fields to tidy, separated by commas. Each one gets a field ending in "_clean", which keeps the spelling, and one ending in "_key", which is for matching.',
				displayOptions: { show: { operation: ['normalizeName'] } },
			},

			// Normalize phone number and find duplicates
			{
				displayName: 'Phone Field',
				name: 'phoneField',
				type: 'string',
				required: true,
				default: 'phone',
				placeholder: 'e.g. phone',
				description: 'Name of the field that holds the phone number. Use a dot for nested fields.',
				displayOptions: { show: { operation: ['normalizePhone'] } },
			},
			{
				displayName: 'Match By',
				name: 'matchMode',
				type: 'options',
				required: true,
				options: [
					{
						name: 'Name Only',
						value: 'name',
						description: 'Similar names, whatever the phone numbers say',
					},
					{
						name: 'Phone and Name',
						value: 'phoneAndName',
						description: 'Same phone number and similar names',
					},
					{
						name: 'Phone Only',
						value: 'phone',
						description: 'Same phone number, whatever the names say',
					},
					{
						name: 'Phone or Name',
						value: 'phoneOrName',
						description: 'Same phone number or similar names, even if the phones differ',
					},
					{
						name: 'Phone, or Name if Phones Do Not Differ',
						value: 'smart',
						description:
							'Same phone number, or similar names where a phone is missing or unreadable',
					},
				],
				default: 'smart',
				description: 'What makes two items possible duplicates',
				displayOptions: { show: { operation: ['findDuplicates'] } },
			},
			{
				displayName: 'Phone Field',
				name: 'duplicatePhoneField',
				type: 'string',
				required: true,
				default: 'phone',
				placeholder: 'e.g. phone',
				description:
					'Name of the field that holds the phone number. It can hold raw numbers, because they are normalized before they are compared.',
				displayOptions: {
					show: {
						operation: ['findDuplicates'],
						matchMode: ['phone', 'phoneAndName', 'phoneOrName', 'smart'],
					},
				},
			},
			{
				displayName: 'Name Field',
				name: 'duplicateNameField',
				type: 'string',
				required: true,
				default: 'name',
				placeholder: 'e.g. name',
				description: 'Name of the field that holds the full name',
				displayOptions: {
					show: {
						operation: ['findDuplicates'],
						matchMode: ['name', 'phoneAndName', 'phoneOrName', 'smart'],
					},
				},
			},
			{
				displayName: 'Default Country',
				name: 'defaultCountry',
				type: 'options',
				required: true,
				options: [
					{ name: 'Bahrain (+973)', value: 'BH' },
					{ name: 'Egypt (+20)', value: 'EG' },
					{ name: 'Kuwait (+965)', value: 'KW' },
					{ name: 'None (Calling Code Required)', value: 'none' },
					{ name: 'Oman (+968)', value: 'OM' },
					{ name: 'Qatar (+974)', value: 'QA' },
					{ name: 'Saudi Arabia (+966)', value: 'SA' },
					{ name: 'United Arab Emirates (+971)', value: 'AE' },
				],
				default: 'EG',
				description: 'Country to assume for numbers written without a calling code',
				displayOptions: { show: { operation: ['normalizePhone', 'findDuplicates'] } },
			},

			{
				displayName: 'Options',
				name: 'options',
				type: 'collection',
				placeholder: 'Add option',
				default: {},
				options: [
					{
						displayName: 'Accept Landlines',
						name: 'acceptLandlines',
						type: 'boolean',
						default: true,
						description:
							'Whether landline numbers count as valid. Turn off for SMS or WhatsApp lists.',
						displayOptions: { show: { '/operation': ['normalizePhone'] } },
					},
					{
						displayName: 'Convert Separators',
						name: 'convertSeparators',
						type: 'boolean',
						default: false,
						description:
							'Whether to also turn the Arabic decimal and thousands separators into "." and ","',
						displayOptions: { show: { '/operation': ['convertDigits'] } },
					},
					{
						displayName: 'Minimum Words in Name',
						name: 'minNameWords',
						type: 'number',
						typeOptions: { minValue: 1, maxValue: 5 },
						default: 2,
						description:
							'Names with fewer words are not matched by name alone, because many people share a first name',
						displayOptions: { show: { '/operation': ['findDuplicates'] } },
					},
					{
						displayName: 'Name Similarity',
						name: 'threshold',
						type: 'number',
						typeOptions: { minValue: 0.5, maxValue: 1, numberPrecision: 2 },
						default: 0.85,
						description:
							'How close every word of two names must be, from 0.5 to 1. Use 1 to match only names that differ in letter forms, marks or spacing.',
						displayOptions: { show: { '/operation': ['findDuplicates'] } },
					},
					{
						displayName: 'Overwrite Result Fields',
						name: 'overwrite',
						type: 'boolean',
						default: false,
						description:
							'Whether to replace a result field that the item already has, for example when cleaning the same list again. The original field is never changed.',
					},
				],
			},
		],
	};

	async execute(this: IExecuteFunctions): Promise<INodeExecutionData[][]> {
		const items = this.getInputData();
		const operation = this.getNodeParameter('operation', 0) as string;
		const returnData: INodeExecutionData[] = [];

		const duplicates = operation === 'findDuplicates' ? flagDuplicates(this, items) : [];

		for (let i = 0; i < items.length; i++) {
			try {
				const options = this.getNodeParameter('options', i, {}) as IDataObject;
				const overwrite = options.overwrite === true;
				let json = items[i].json;

				switch (operation) {
					case 'convertDigits': {
						for (const field of readFieldList(this, 'digitFields', i)) {
							const value = getField(json, field);
							let converted = value ?? null;
							if (typeof value === 'string') {
								const text = options.convertSeparators ? toLatinSeparators(value) : value;
								converted = toLatinDigits(text);
							}
							const values = { _latin: converted as IDataObject[string] };
							json = addBeside(json, field, values, overwrite);
						}
						break;
					}

					case 'normalizeName': {
						for (const field of readFieldList(this, 'nameFields', i)) {
							const name = asText(getField(json, field));
							const values = { _clean: cleanName(name), _key: nameKey(name) };
							json = addBeside(json, field, values, overwrite);
						}
						break;
					}

					case 'normalizePhone': {
						const field = readField(this, 'phoneField', i);
						const country = this.getNodeParameter('defaultCountry', i) as CountryParameter;
						const phone = normalizePhone(getField(json, field), {
							defaultCountry: country === 'none' ? undefined : country,
							acceptLandlines: options.acceptLandlines !== false,
						});
						const values = {
							_e164: phone.e164,
							_status: phone.status,
							_country: phone.country,
							_type: phone.type,
							_issue: phone.issue,
						};
						json = addBeside(json, field, values, overwrite);
						break;
					}

					case 'findDuplicates': {
						const result = duplicates[i];
						const values = {
							_status: result.status,
							_group: result.group,
							_match_index: result.matchIndex,
							_score: result.score,
							_reason: result.reason,
						};
						json = addBeside(json, 'duplicate', values, overwrite);
						break;
					}

					default:
						throw new NodeOperationError(this.getNode(), `Unknown operation: ${operation}`, {
							itemIndex: i,
						});
				}

				returnData.push({ ...items[i], json, pairedItem: { item: i } });
			} catch (error) {
				if (this.continueOnFail()) {
					returnData.push({
						json: { ...items[i].json, error: (error as Error).message },
						pairedItem: { item: i },
					});
					continue;
				}
				throw new NodeOperationError(this.getNode(), error as Error, {
					itemIndex: i,
					description:
						error instanceof FieldExistsError
							? 'Rename that field, or turn on "Overwrite Result Fields" in the node options.'
							: undefined,
				});
			}
		}

		return [returnData];
	}
}

function readField(context: IExecuteFunctions, parameter: string, itemIndex: number): string {
	const field = (context.getNodeParameter(parameter, itemIndex) as string).trim();
	if (field === '') {
		throw new NodeOperationError(context.getNode(), 'Enter the name of the field to clean', {
			itemIndex,
		});
	}
	return field;
}

function readFieldList(context: IExecuteFunctions, parameter: string, itemIndex: number): string[] {
	const fields = parseFieldList(context.getNodeParameter(parameter, itemIndex) as string);
	if (fields.length === 0) {
		throw new NodeOperationError(context.getNode(), 'Enter the name of at least one field', {
			itemIndex,
		});
	}
	return fields;
}

function flagDuplicates(context: IExecuteFunctions, items: INodeExecutionData[]) {
	if (items.length === 0) return [];
	// Every item is compared with every other one, so the matching rules are read once.
	const mode = context.getNodeParameter('matchMode', 0) as MatchMode;
	const options = context.getNodeParameter('options', 0, {}) as IDataObject;
	const usesPhone = mode !== 'name';
	const usesName = mode !== 'phone';

	const records = items.map(({ json }, i) => {
		const country = context.getNodeParameter('defaultCountry', i) as CountryParameter;
		const phone = usesPhone
			? phoneKey(getField(json, readField(context, 'duplicatePhoneField', i)), {
					defaultCountry: country === 'none' ? undefined : country,
				})
			: null;
		const name = usesName
			? asText(getField(json, readField(context, 'duplicateNameField', i)))
			: undefined;
		return { name, phone };
	});

	return findDuplicates(records, {
		mode,
		threshold: (options.threshold as number | undefined) ?? 0.85,
		minNameWords: (options.minNameWords as number | undefined) ?? 2,
	});
}
