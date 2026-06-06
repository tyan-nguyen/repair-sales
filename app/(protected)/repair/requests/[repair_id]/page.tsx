import { RepairDetailPage } from "@/components/repair/repair-detail-page";

type RepairDetailRoutePageProps = {
  params: Promise<{
    repair_id: string;
  }>;
};

export default async function RepairDetailRoutePage({ params }: RepairDetailRoutePageProps) {
  const { repair_id } = await params;

  return <RepairDetailPage repairId={repair_id} />;
}

