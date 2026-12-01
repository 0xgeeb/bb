import { activityFeed } from '@/lib/activity';
import { listAlerts } from '@/lib/alerts';
import { db } from '@/lib/server/db';
import { Prefetched } from '@/lib/server/prefetch';
import { currentProfileId } from '@/lib/server/session';
import { ActivityView } from './ActivityView';

export default async function ActivityPage() {
  const profileId = await currentProfileId();
  return (
    <Prefetched
      queries={
        profileId
          ? [
              { key: ['activity'], load: () => activityFeed(db(), profileId) },
              { key: ['alerts'], load: () => listAlerts(db(), profileId) },
            ]
          : []
      }
    >
      <ActivityView />
    </Prefetched>
  );
}
