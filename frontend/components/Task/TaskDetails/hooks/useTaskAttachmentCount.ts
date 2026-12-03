import { useEffect, useState } from 'react';
import { fetchAttachments } from '../../../../utils/attachmentsService';

/** Tracks the attachment count shown as a dot on the Attachments pill. */
export const useTaskAttachmentCount = (taskUid: string | undefined) => {
    const [attachmentCount, setAttachmentCount] = useState(0);

    useEffect(() => {
        const loadAttachmentCount = async () => {
            if (taskUid) {
                try {
                    const attachments = await fetchAttachments(taskUid);
                    setAttachmentCount(attachments.length);
                } catch (error) {
                    console.error('Error loading attachment count:', error);
                }
            }
        };

        loadAttachmentCount();
    }, [taskUid]);

    return { attachmentCount, setAttachmentCount };
};
