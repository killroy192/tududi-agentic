import { Area } from '../../../entities/Area';
import { Project } from '../../../entities/Project';
import { Tag } from '../../../entities/Tag';

const toSlug = (name: string): string =>
    name
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-|-$/g, '');

export const getProjectLink = (project: Project): string =>
    project.uid
        ? `/project/${project.uid}-${toSlug(project.name)}`
        : `/project/${project.id}`;

export const getTagLink = (tag: Tag): string =>
    tag.uid
        ? `/tag/${tag.uid}-${toSlug(tag.name)}`
        : `/tag/${encodeURIComponent(tag.name)}`;

export const getAreaLink = (area: Area): string =>
    area.uid ? `/area/${area.uid}-${toSlug(area.name)}` : `/area/${area.id}`;
