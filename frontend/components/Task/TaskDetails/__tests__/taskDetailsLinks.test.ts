import { getAreaLink, getProjectLink, getTagLink } from '../taskDetailsLinks';

describe('taskDetailsLinks', () => {
    describe('getProjectLink', () => {
        it('builds a uid-slug link when the project has a uid', () => {
            const project = { id: 7, uid: 'p1', name: 'My Big  Project!' };

            expect(getProjectLink(project)).toBe('/project/p1-my-big-project');
        });

        it('trims leading and trailing separators from the slug', () => {
            const project = { uid: 'p2', name: '  --Launch 2.0--  ' };

            expect(getProjectLink(project)).toBe('/project/p2-launch-2-0');
        });

        it('falls back to the numeric id when the project has no uid', () => {
            const project = { id: 7, name: 'My Project' };

            expect(getProjectLink(project)).toBe('/project/7');
        });
    });

    describe('getTagLink', () => {
        it('builds a uid-slug link when the tag has a uid', () => {
            const tag = { id: 3, uid: 't1', name: 'Home & Garden' };

            expect(getTagLink(tag)).toBe('/tag/t1-home-garden');
        });

        it('falls back to the URI-encoded name when the tag has no uid', () => {
            const tag = { id: 3, name: 'home & garden' };

            expect(getTagLink(tag)).toBe('/tag/home%20%26%20garden');
        });
    });

    describe('getAreaLink', () => {
        it('builds a uid-slug link when the area has a uid', () => {
            const area = { id: 5, uid: 'a1', name: 'Health' };

            expect(getAreaLink(area)).toBe('/area/a1-health');
        });

        it('falls back to the numeric id when the area has no uid', () => {
            const area = { id: 5, name: 'Health' };

            expect(getAreaLink(area)).toBe('/area/5');
        });
    });
});
