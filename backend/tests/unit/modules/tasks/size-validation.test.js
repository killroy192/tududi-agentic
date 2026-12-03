const {
    validateTaskSize,
} = require('../../../../modules/tasks/utils/validation');
const {
    buildTaskAttributes,
    buildUpdateAttributes,
} = require('../../../../modules/tasks/core/builders');

describe('validateTaskSize', () => {
    it.each([
        ['absent', {}],
        ['null', { size: null }],
        ['S', { size: 'S' }],
        ['M', { size: 'M' }],
        ['L', { size: 'L' }],
        ['XL', { size: 'XL' }],
    ])('accepts %s', (_label, body) => {
        expect(() => validateTaskSize(body)).not.toThrow();
    });

    it.each([
        ['"XXL"', 'XXL'],
        ['lowercase "m"', 'm'],
        ['" M"', ' M'],
        ['empty string', ''],
        ['string "null"', 'null'],
        ['number', 3],
        ['boolean', true],
        ['object', {}],
        ['array', ['M']],
    ])(
        'rejects %s with a message naming the allowed values',
        (_label, size) => {
            expect(() => validateTaskSize({ size })).toThrow(
                'Invalid size. Allowed values: S, M, L, XL, or null.'
            );
        }
    );

    it('accepts a missing body', () => {
        expect(() => validateTaskSize(undefined)).not.toThrow();
    });
});

describe('size in task builders', () => {
    const existingTask = {
        name: 'Existing',
        priority: 1,
        status: 0,
        size: 'L',
        recurrence_type: 'none',
    };

    it('defaults size to null on create when omitted', () => {
        const attrs = buildTaskAttributes({ name: 'New' }, 1, 'UTC');
        expect(attrs.size).toBeNull();
    });

    it('uses the provided size on create', () => {
        const attrs = buildTaskAttributes(
            { name: 'New', size: 'XL' },
            1,
            'UTC'
        );
        expect(attrs.size).toBe('XL');
    });

    it('leaves size out of update attributes when omitted', () => {
        const attrs = buildUpdateAttributes(
            { name: 'Renamed' },
            existingTask,
            'UTC'
        );
        expect(attrs).not.toHaveProperty('size');
    });

    it('includes null in update attributes to clear the size', () => {
        const attrs = buildUpdateAttributes(
            { size: null },
            existingTask,
            'UTC'
        );
        expect(attrs.size).toBeNull();
    });

    it('includes a new size in update attributes', () => {
        const attrs = buildUpdateAttributes({ size: 'S' }, existingTask, 'UTC');
        expect(attrs.size).toBe('S');
    });
});
