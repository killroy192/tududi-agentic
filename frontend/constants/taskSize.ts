import { TaskSize } from '../entities/Task';

export const TASK_SIZES: readonly TaskSize[] = ['S', 'M', 'L', 'XL'];

/** i18n key and English fallback describing each size code in menus. */
export const TASK_SIZE_DESCRIPTIONS: Record<
    TaskSize,
    { key: string; fallback: string }
> = {
    S: { key: 'task.size.small', fallback: 'Small' },
    M: { key: 'task.size.medium', fallback: 'Medium' },
    L: { key: 'task.size.large', fallback: 'Large' },
    XL: { key: 'task.size.extraLarge', fallback: 'Extra large' },
};
