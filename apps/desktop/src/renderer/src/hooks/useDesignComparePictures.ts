import { useEffect, useState } from 'react';

/** The two pictures of a design check, asked from the host by id (they are files it kept, not part of the message). */
export function useDesignComparePictures(id: string) {
  const [pictures, setPictures] = useState<{ design: string | null; build: string | null } | 'loading'>('loading');
  useEffect(() => {
    let stale = false;
    void Promise.all([window.agentApi.designComparePicture(id, 'design'), window.agentApi.designComparePicture(id, 'build')])
      .then(([design, build]) => { if (!stale) setPictures({ design, build }); })
      .catch(() => { if (!stale) setPictures({ design: null, build: null }); });
    return () => { stale = true; };
  }, [id]);
  return pictures;
}
