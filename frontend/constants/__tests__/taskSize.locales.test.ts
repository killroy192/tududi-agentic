import fs from 'fs';
import path from 'path';

const LOCALES_DIR = path.resolve(__dirname, '../../../public/locales');

const REQUIRED_SIZE_KEYS = [
    'none',
    'label',
    'ariaLabel',
    'small',
    'medium',
    'large',
    'extraLarge',
    'updated',
    'errorNoAccess',
    'errorGeneric',
];

const locales = fs
    .readdirSync(LOCALES_DIR)
    .filter((entry) =>
        fs.existsSync(path.join(LOCALES_DIR, entry, 'translation.json'))
    );

const readTranslations = (locale: string) =>
    JSON.parse(
        fs.readFileSync(
            path.join(LOCALES_DIR, locale, 'translation.json'),
            'utf8'
        )
    );

describe('task size translations', () => {
    it('covers all 25 supported locales', () => {
        expect(locales).toHaveLength(25);
    });

    it.each(locales)('%s defines every task.size key', (locale) => {
        const sizeTranslations = readTranslations(locale).task?.size ?? {};

        REQUIRED_SIZE_KEYS.forEach((key) => {
            expect(typeof sizeTranslations[key]).toBe('string');
            expect(sizeTranslations[key].trim()).not.toBe('');
        });
        expect(sizeTranslations.ariaLabel).toContain('{{size}}');
    });
});
