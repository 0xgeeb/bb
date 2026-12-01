import { Home } from '@/components/Home';
import { currentProfileId } from '@/lib/server/session';

export default async function Page() {
  return <Home signedIn={!!(await currentProfileId())} />;
}
