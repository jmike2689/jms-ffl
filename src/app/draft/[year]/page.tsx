import { notFound } from 'next/navigation';
import { DraftRoom } from '@/components/draft/DraftRoom';

export default async function DraftYearPage({ params }: { params: Promise<{ year: string }> }) {
  const { year } = await params;
  const n = Number(year);
  if (!/^\d{4}$/.test(year) || n < 2026 || n > 2100) notFound();
  return <DraftRoom year={n} />;
}
