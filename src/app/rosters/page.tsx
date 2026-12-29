import type { Metadata } from 'next';
import { RosterRoom } from '@/components/rosters/RosterRoom';

export const metadata: Metadata = { title: "Roster Room · JM's FFL" };

export default function RostersPage() {
  return <RosterRoom />;
}
