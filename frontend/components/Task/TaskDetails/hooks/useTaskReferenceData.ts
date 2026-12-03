import { useEffect } from 'react';
import { useStore } from '../../../../store/useStore';

/** Loads tags and areas once if they are neither loaded nor loading. */
export const useTaskReferenceData = () => {
    const hasLoadedTags = useStore((state) => state.tagsStore.hasLoaded);
    const isLoadingTags = useStore((state) => state.tagsStore.isLoading);
    const hasLoadedAreas = useStore((state) => state.areasStore.hasLoaded);
    const isLoadingAreas = useStore((state) => state.areasStore.isLoading);

    useEffect(() => {
        if (!hasLoadedTags && !isLoadingTags) {
            useStore.getState().tagsStore.loadTags();
        }
    }, [hasLoadedTags, isLoadingTags]);

    useEffect(() => {
        if (!hasLoadedAreas && !isLoadingAreas) {
            useStore.getState().areasStore.loadAreas();
        }
    }, [hasLoadedAreas, isLoadingAreas]);
};
