import { CreatorInbox } from "@/app/components/CreatorInbox";
import { getArenaMetrics } from "@/lib/arena";
import { getCreatorProfile, getInboxEmails } from "@/lib/data";

export default function Home() {
  const creator = getCreatorProfile();
  const emails = getInboxEmails();
  const arenaMetrics = getArenaMetrics();

  return (
    <CreatorInbox
      creator={creator}
      emails={emails}
      arenaMetrics={arenaMetrics}
    />
  );
}
